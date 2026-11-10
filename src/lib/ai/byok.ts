/**
 * BYOK — bring your own key.
 *
 * A user connects a provider with their own credential, then registers the
 * models they want from it. Those models appear in the picker beside Siora's
 * hosted ones and run entirely on the user's key: **Siora pays nothing for a
 * BYOK request**, which is the whole point (TICKET-078 — survival past
 * 2026-12-01, when Workers AI leaves Cloudflare startup credits).
 *
 * Storage reuses the existing `secrets` table (AES-256-GCM via `MASTER_KEY`,
 * one row per `user_id + secret_key`) and the `models` table, which already
 * modelled user-registered models but had no consumer before this.
 *
 * Slug convention: `byok:<modelRowId>`. The prefix is what tells
 * `resolveLanguageModel` and the billing gate that a request is BYOK — a slug
 * without it can only ever resolve to a hosted model.
 */
import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import type { LanguageModel } from 'ai'
import { getDb } from '#/db'
import { models as modelsTable, secrets as secretsTable } from '#/db/schema.ts'
// Provider metadata lives in a client-safe module so components can import it
// without pulling this file's DB stack into the browser bundle. The model
// payload is a separate generated module: it is ~232 kB and only the server
// (validation, toSioraModel) needs it eagerly.
export {
  BYOK_PREFIX,
  isByokSlug,
  byokSlugFor,
  byokRowIdFromSlug,
} from './byok-catalog.ts'
export type { ByokCatalogModel } from './byok-catalog.ts'

import { byokSlugFor, byokRowIdFromSlug } from './byok-catalog.ts'
import { byokProviders } from './providers.generated.ts'
import { byokProviderModels } from './provider-models.generated.ts'
import type { SioraModel } from './model.ts'

export type ByokProviderDef = {
  id: string
  name: string
  kind: 'openai-compatible' | 'openai' | 'anthropic' | 'google'
  api: string
  keyLabel: string
  keyUrl: string
  doc: string
  headers?: Record<string, string>
  models: readonly import('./byok-catalog.ts').ByokCatalogModel[]
}

const allProviders: ByokProviderDef[] = Object.keys(byokProviders).map(id => {
  const summary = byokProviders[id as keyof typeof byokProviders] as Record<string, unknown>
  const models = (byokProviderModels as unknown as Record<string, unknown>)[id]
  return { ...summary, models } as unknown as ByokProviderDef
})

export const providers: ByokProviderDef[] = allProviders

export function getProvider(id: string): ByokProviderDef | undefined {
  return allProviders.find(p => p.id === id)
}

export type ByokProviderId = keyof typeof byokProviders

// ── Key storage ─────────────────────────────────────────────────────────────

const KEY_NAME = (providerId: string) => `byok:${providerId}`

async function masterKey(): Promise<string> {
  const { getBindings } = await import('#/lib/bindings.ts')
  const b = await getBindings()
  const key = b.MASTER_KEY?.trim()
  if (!key) {
    throw new Error('MASTER_KEY is required to store BYOK credentials')
  }
  return key
}

function keyBytes(key: string): Buffer {
  const b = Buffer.from(key)
  if (b.length === 64 && /^[0-9a-fA-F]+$/.test(key)) return Buffer.from(key, 'hex')
  if (b.length >= 32) return b.subarray(0, 32)
  throw new Error('MASTER_KEY must be at least 32 bytes (or 64 hex chars)')
}

function encrypt(plaintext: string, key: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyBytes(key), iv)
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return {
    ciphertext: Buffer.concat([enc, cipher.getAuthTag()]).toString('base64'),
    iv: iv.toString('base64'),
  }
}

function decrypt(ciphertext: string, iv: string, key: string): string {
  const raw = Buffer.from(ciphertext, 'base64')
  const authTag = raw.subarray(raw.length - 16)
  const data = raw.subarray(0, raw.length - 16)
  const decipher = createDecipheriv('aes-256-gcm', keyBytes(key), Buffer.from(iv, 'base64'))
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

/**
 * Persist a provider credential. `extra` carries per-provider settings that
 * are not secret but must travel with the key (currently Cloudflare's account
 * id, which is part of the base URL).
 */
export async function saveProviderKey(
  userId: string,
  providerId: string,
  apiKey: string,
  extra: { accountId?: string } = {},
): Promise<void> {
  const db = await getDb()
  const payload = JSON.stringify({ apiKey, ...extra })
  const { ciphertext, iv } = encrypt(payload, await masterKey())
  await db
    .insert(secretsTable)
    .values({ userId, secretKey: KEY_NAME(providerId), ciphertext, iv })
    .onConflictDoUpdate({
      target: [secretsTable.userId, secretsTable.secretKey],
      set: { ciphertext, iv },
    })
}

export interface ProviderCredential {
  apiKey: string
  accountId?: string
}

export async function readProviderKey(
  userId: string,
  providerId: string,
): Promise<ProviderCredential | null> {
  const db = await getDb()
  const [row] = await db
    .select()
    .from(secretsTable)
    .where(and(eq(secretsTable.userId, userId), eq(secretsTable.secretKey, KEY_NAME(providerId))))
  if (!row) return null
  try {
    return JSON.parse(decrypt(row.ciphertext, row.iv, await masterKey())) as ProviderCredential
  } catch {
    return null
  }
}

export async function deleteProviderKey(userId: string, providerId: string): Promise<void> {
  const db = await getDb()
  // Models registered against this provider go with it — a model with no key
  // is unselectable, and leaving it would show a permanently broken entry.
  await db
    .delete(modelsTable)
    .where(and(eq(modelsTable.userId, userId), eq(modelsTable.provider, providerId)))
  await db
    .delete(secretsTable)
    .where(and(eq(secretsTable.userId, userId), eq(secretsTable.secretKey, KEY_NAME(providerId))))
}

/** Which providers this user has a key for. Never returns the key itself. */
export async function listConnectedProviders(userId: string): Promise<string[]> {
  const db = await getDb()
  const rows = await db
    .select({ secretKey: secretsTable.secretKey })
    .from(secretsTable)
    .where(eq(secretsTable.userId, userId))
  return rows
    .map(r => r.secretKey)
    .filter(k => k.startsWith('byok:'))
    .map(k => k.slice('byok:'.length))
}

// ── Model resolution ────────────────────────────────────────────────────────

export interface ByokModelRow {
  id: string
  name: string
  modelId: string
  provider: string
}

/** A user's registered models, newest first. */
export async function listUserModels(userId: string): Promise<ByokModelRow[]> {
  const db = await getDb()
  const rows = await db
    .select({
      id: modelsTable.id,
      name: modelsTable.name,
      modelId: modelsTable.modelId,
      provider: modelsTable.provider,
    })
    .from(modelsTable)
    .where(and(eq(modelsTable.userId, userId), eq(modelsTable.isActive, true)))
  return rows
}

export async function getUserModel(userId: string, rowId: string): Promise<ByokModelRow | null> {
  const db = await getDb()
  const [row] = await db
    .select({
      id: modelsTable.id,
      name: modelsTable.name,
      modelId: modelsTable.modelId,
      provider: modelsTable.provider,
    })
    .from(modelsTable)
    .where(and(eq(modelsTable.userId, userId), eq(modelsTable.id, rowId)))
  return row ?? null
}

/**
 * Builds the provider client for a credential. Each runtime family has its own
 * SDK; everything OpenAI-shaped shares one path, which is why adding a
 * compatible provider needs no code.
 */
function buildProviderClient(def: ByokProviderDef, cred: ProviderCredential) {
  switch (def.kind) {
    case 'anthropic':
      return createAnthropic({ apiKey: cred.apiKey })
    case 'google':
      return createGoogleGenerativeAI({ apiKey: cred.apiKey })
    case 'openai':
      return createOpenAI({ apiKey: cred.apiKey })
    case 'openai-compatible': {
      const baseURL = def.api.replace('${accountId}', cred.accountId ?? '')
      if (def.api.includes('${accountId}') && !cred.accountId) {
        throw new Error(`${def.name} needs an account id alongside the key`)
      }
      return createOpenAICompatible({
        name: def.id,
        apiKey: cred.apiKey,
        baseURL,
        ...(def.headers ? { headers: def.headers } : {}),
        includeUsage: true,
      })
    }
  }
}

/** Maps a user's registered model row to a live language model. */
export async function resolveByokLanguageModel(
  userId: string,
  row: ByokModelRow,
): Promise<LanguageModel> {
  const def = getProvider(row.provider)
  if (!def) throw new Error(`Unknown BYOK provider: ${row.provider}`)

  const cred = await readProviderKey(userId, row.provider)
  if (!cred) throw new Error(`No ${def.name} key connected — reconnect the provider`)

  const client = buildProviderClient(def, cred)
  return client(row.modelId) as unknown as LanguageModel
}

/**
 * Entry point used by `provider.ts` for a `byok:` slug. Returns the same
 * `ResolvedModel` shape a hosted model does, with `byok: true` so the billing
 * gate can skip the ledger entirely.
 */
export async function resolveByokForUser(
  slug: string,
  userId: string | null | undefined,
): Promise<{ model: SioraModel; languageModel: LanguageModel; byok: true }> {
  if (!userId) throw new Error('A BYOK model requires a signed-in user')
  const row = await getUserModel(userId, byokRowIdFromSlug(slug))
  if (!row) throw new Error('That model is no longer registered')
  const languageModel = await resolveByokLanguageModel(userId, row)
  return { model: toSioraModel(row), languageModel, byok: true }
}

/**
 * A `SioraModel` view of a user's registered model, so the picker and the
 * composer can render it through exactly the same code as a hosted model.
 *
 * `tier: 'free'` on purpose: a BYOK model is never gated, because the user is
 * paying for it directly. `pricing` is the provider's published rate, shown as
 * information ("what this costs *you*"), never billed by Siora.
 */
export function toSioraModel(row: ByokModelRow): SioraModel & { modelId: string } {
  const def = getProvider(row.provider)
  const meta = def?.models.find(m => m.id === row.modelId)
  return {
    value: byokSlugFor(row.id),
    // The provider's own model id, surfaced so the UI can show the real name
    // rather than the internal `byok:<uuid>` slug.
    modelId: row.modelId,
    label: row.name || meta?.name || row.modelId,
    description: meta?.description || `${def?.name ?? row.provider} · your key`,
    provider: def?.name ?? row.provider,
    providerId: def?.id ?? row.provider,
    tier: 'free',
    capabilities: {
      vision: !!meta?.vision,
      reasoning: !!meta?.reasoning,
      toolCalling: meta?.toolCalling ?? true,
      filePart: !!meta?.filePart,
      pdf: false,
    },
    defaults: {
      temperature: 0.7,
      maxTokens: Math.min(meta?.maxOutput || 8192, 8192),
      contextWindow: meta?.context || 128000,
    },
    pricing: {
      input: meta?.cost?.input ?? 0,
      output: meta?.cost?.output ?? 0,
      ...(meta?.cost?.cachedInput != null ? { cachedInput: meta.cost.cachedInput } : {}),
    },
  }
}

/**
 * Verifies a credential by asking the provider for its model list. Cheap,
 * universally supported, and does not consume tokens.
 *
 * `/models` is not actually universal: Cloudflare Workers AI answers 405 on
 * `…/ai/v1/models` because its OpenAI-compatible surface only implements
 * `/chat/completions`. So a missing listing is not a bad key — when the
 * listing 404s or 405s we fall back to the one endpoint every compatible
 * provider must implement, a minimal chat completion.
 */
export async function testProviderKey(
  providerId: string,
  apiKey: string,
  accountId?: string,
): Promise<{ ok: boolean; message: string }> {
  const def = getProvider(providerId)
  if (!def) return { ok: false, message: 'Unknown provider' }

  try {
    let url: string
    let fallback: { url: string; body: unknown } | null = null
    const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}` }
    switch (def.kind) {
      case 'anthropic':
        url = 'https://api.anthropic.com/v1/models'
        headers['x-api-key'] = apiKey
        headers['anthropic-version'] = '2023-06-01'
        delete headers.Authorization
        break
      case 'google':
        url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
        delete headers.Authorization
        break
      case 'openai':
        url = 'https://api.openai.com/v1/models'
        break
      default: {
        let base: string
        if (def.api.includes('${accountId}')) {
          if (!accountId) return { ok: false, message: 'Account ID is required for this provider' }
          base = def.api.replace('${accountId}', accountId)
        } else {
          base = def.api
        }
        base = base.replace(/\/$/, '')
        url = `${base}/models`
        // A provider that does not implement /models still implements chat.
        const firstModel = def.models[0]?.id
        if (firstModel) {
          fallback = {
            url: `${base}/chat/completions`,
            body: {
              model: firstModel,
              messages: [{ role: 'user', content: 'ping' }],
              max_tokens: 1,
              stream: false,
            },
          }
        }
      }
    }

    const res = await fetch(url, { headers })

    // 404/405 means "this provider has no model listing", not "bad key".
    if ((res.status === 404 || res.status === 405) && fallback) {
      const probe = await fetch(fallback.url, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(fallback.body),
      })
      if (probe.ok) return { ok: true, message: 'Connected' }
      if (probe.status === 401 || probe.status === 403) {
        return { ok: false, message: 'Key rejected by the provider' }
      }
      // 400 with a valid key usually means the model id is unavailable on this
      // account, which is still a working credential.
      if (probe.status === 400) return { ok: true, message: 'Connected' }
      return { ok: false, message: `Provider responded ${probe.status}` }
    }

    if (res.ok) return { ok: true, message: 'Connected' }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: 'Key rejected by the provider' }
    }
    return { ok: false, message: `Provider responded ${res.status}` }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Connection failed' }
  }
}
