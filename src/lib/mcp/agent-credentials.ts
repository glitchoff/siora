/**
 * Agent credentials — the write-only secrets an agent asks for at setup.
 *
 * The distinction this exists for: a user may have no GitHub MCP connection and
 * still hold a GitHub token. An agent that needs GitHub should accept either,
 * because what it needs is access, not a row in someone's app list.
 *
 * Storage reuses `lib/secrets/store.ts` (AES-256-GCM, one `secrets` row per
 * user + key) rather than adding a second crypto path. Keys are namespaced
 * `agent:<modeId>:<key>` so two agents cannot collide and deleting an agent's
 * credential is a prefix operation.
 *
 * Everything here is write-only from the client's point of view: `listAgentCredentials`
 * returns which keys are set, never the values. Nothing in this module is
 * imported by the client bundle.
 */
import {
  deleteSecret,
  listSecretKeys,
  putSecret,
  readSecret,
} from '#/lib/secrets/store'
import { getCatalogItem } from '#/lib/mcp/catalogue'
import type { ModeCredentialSpec } from '#/lib/modes/types'

const PREFIX = 'agent:'

function secretKey(modeId: string, key: string): string {
  return `${PREFIX}${modeId}:${key}`
}

interface StoredCredential {
  value: string
  headerName?: string
  headerPrefix?: string
}

/** Save (or replace) one credential for an agent. */
export async function saveAgentCredential(
  userId: string,
  modeId: string,
  key: string,
  value: string,
): Promise<void> {
  const trimmed = value.trim()
  if (!trimmed) throw new Error('Credential is empty')
  await putSecret(userId, secretKey(modeId, key), { value: trimmed } satisfies StoredCredential)
}

/** Read a credential's plaintext value, or null. Server-side only. */
export async function readAgentCredential(
  userId: string,
  modeId: string,
  key: string,
): Promise<string | null> {
  const stored = await readSecret<StoredCredential>(userId, secretKey(modeId, key))
  return stored?.value ?? null
}

/** Which of an agent's credential keys the user has set. Never the values. */
export async function listAgentCredentials(
  userId: string,
  specs: ModeCredentialSpec[],
  modeId: string,
): Promise<{ key: string; set: boolean }[]> {
  const keys = new Set(await listSecretKeys(userId))
  return specs.map((spec) => ({ key: spec.key, set: keys.has(secretKey(modeId, spec.key)) }))
}

/** Remove every credential belonging to an agent. */
export async function clearAgentCredentials(userId: string, modeId: string): Promise<void> {
  const keys = await listSecretKeys(userId)
  const own = keys.filter((k) => k.startsWith(`${PREFIX}${modeId}:`))
  await Promise.all(own.map((k) => deleteSecret(userId, k)))
}

/**
 * Turn a saved credential into a usable connection.
 *
 * Called at setup, never on the chat hot path: `prepareChatRequest` must stay
 * read-only, and a write there would run again on the DO's re-validation.
 *
 * Creates a server row for the catalogue entry the credential `satisfies`, with
 * the token as a static header. That means the agent reaches its tools through
 * `resolveAuthHeader` exactly as it would for a user-connected server — one
 * path, and no special case inside the MCP client.
 *
 * Idempotent: an existing row for that catalogId is left alone, so a user who
 * already connected GitHub does not get a second one.
 */
export async function provisionConnectionFromCredential(
  userId: string,
  spec: ModeCredentialSpec,
  value: string,
): Promise<{ created: boolean; catalogId?: string; reason?: string }> {
  if (!spec.satisfies) return { created: false, reason: 'no satisfies' }

  const item = getCatalogItem(spec.satisfies)
  if (!item) return { created: false, reason: `unknown catalogue id ${spec.satisfies}` }

  const { listUserMcpServers, createMcpServer } = await import('#/lib/db/mcp-servers.ts')
  const existing = (await listUserMcpServers(userId)).find((s) => s.catalogId === item.id)
  if (existing) return { created: false, catalogId: item.id, reason: 'already connected' }

  // OAuth is a redirect flow, not a value. Creating the row is all we can do
  // here; `startOauth` on the client then sends the user to the provider, and
  // the callback stores the minted token. A pasted token is useless for these
  // servers, so refuse rather than create a row that can never authenticate.
  if (spec.kind === 'oauth' || item.auth === 'oauth') {
    await createMcpServer(userId, {
      catalogId: item.id,
      name: item.name,
      transportType: item.transport === 'sse' ? 'sse' : 'http',
      url: item.url,
      authType: 'oauth',
    })
    return { created: true, catalogId: item.id, reason: 'oauth:authorize' }
  }

  const row = await createMcpServer(userId, {
    catalogId: item.id,
    name: item.name,
    transportType: item.transport === 'sse' ? 'sse' : 'http',
    url: item.url,
    authType: 'apiKey',
  })

  // The row is created with `authType: 'apiKey'`, which `resolveAuthHeader`
  // serves from `headerValue`. Store it under the same secret namespace the MCP
  // layer reads, so nothing downstream needs to know a credential created it.
  const { saveMcpSecret } = await import('#/lib/mcp/secrets.ts')
  await saveMcpSecret(userId, row.id, {
    headerName: spec.headerName ?? 'Authorization',
    headerValue: `${spec.headerPrefix ?? 'Bearer '}${value}`,
  })

  return { created: true, catalogId: item.id }
}
