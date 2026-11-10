/**
 * Generates `src/lib/ai/providers.generated.ts` from the models.dev catalog.
 *
 * BYOK needs a provider list with model metadata (names, context limits,
 * capabilities) so a connected key immediately shows its models. Fetching
 * models.dev at runtime would put a third-party round-trip on the chat path
 * and fail closed when the catalog is down, so the slice is generated at
 * build-authoring time and committed.
 *
 * Run:  npx tsx scripts/sync-models-dev.ts
 *
 * Only providers in `PROVIDERS` are emitted. Adding a provider means adding it
 * here and re-running; the output is a plain data module with no runtime deps.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const CATALOG_URL = 'https://models.dev/api.json'
const OUT = join(import.meta.dirname, '..', 'src', 'lib', 'ai', 'providers.generated.ts')
/** Model lists — large, imported lazily by the settings UI only. */
const OUT_MODELS = join(import.meta.dirname, '..', 'src', 'lib', 'ai', 'provider-models.generated.ts')

interface CatalogModel {
  id: string
  name: string
  description?: string
  reasoning?: boolean
  tool_call?: boolean
  structured_output?: boolean
  attachment?: boolean
  modalities?: { input?: string[]; output?: string[] }
  limit?: { context?: number; output?: number }
  cost?: { input?: number; output?: number; cache_read?: number }
  status?: string
  release_date?: string
}

interface CatalogProvider {
  id: string
  name: string
  npm?: string
  api?: string
  env?: string[]
  doc?: string
  models: Record<string, CatalogModel>
}

/**
 * Providers offered for BYOK. `api` is overridden where models.dev leaves it
 * out or uses a template — Cloudflare's needs the account id interpolated, and
 * OpenAI/Anthropic resolve through their own SDKs.
 */
const PROVIDERS: {
  id: string
  /** Display name override. */
  name?: string
  /** Runtime family. */
  kind: 'openai-compatible' | 'openai' | 'anthropic' | 'google'
  /** Base URL override (supports `${accountId}` interpolation). */
  api?: string
  /** Credential label shown in settings. */
  keyLabel?: string
  /** Where the user gets a key. */
  keyUrl?: string
  /** Extra headers every request needs. */
  headers?: Record<string, string>
  /** Cap the emitted models (catalog order is roughly popularity). */
  limit?: number
}[] = [
  {
    id: 'cloudflare-workers-ai',
    name: 'Cloudflare Workers AI',
    kind: 'openai-compatible',
    api: 'https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1',
    keyLabel: 'Paste your API token',
    keyUrl: 'https://dash.cloudflare.com/profile/api-tokens',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    kind: 'openai-compatible',
    api: 'https://integrate.api.nvidia.com/v1',
    keyLabel: 'Paste your API key',
    keyUrl: 'https://build.nvidia.com/',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    kind: 'openai',
    keyLabel: 'Paste your API key',
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    kind: 'anthropic',
    keyLabel: 'Paste your API key',
    keyUrl: 'https://console.anthropic.com/settings/keys',
  },
  {
    id: 'google',
    name: 'Google Gemini',
    kind: 'google',
    keyLabel: 'Paste your API key',
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    kind: 'openai-compatible',
    api: 'https://openrouter.ai/api/v1',
    keyLabel: 'Paste your API key',
    keyUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'groq',
    name: 'Groq',
    kind: 'openai-compatible',
    api: 'https://api.groq.com/openai/v1',
    keyLabel: 'Paste your API key',
    keyUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    kind: 'openai-compatible',
    api: 'https://api.deepseek.com',
    keyLabel: 'Paste your API key',
    keyUrl: 'https://platform.deepseek.com/api_keys',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    kind: 'openai-compatible',
    api: 'https://api.mistral.ai/v1',
    keyLabel: 'Paste your API key',
    keyUrl: 'https://console.mistral.ai/api-keys',
  },
  {
    id: 'xai',
    name: 'xAI',
    kind: 'openai-compatible',
    api: 'https://api.x.ai/v1',
    keyLabel: 'Paste your API key',
    keyUrl: 'https://console.x.ai/',
  },
]

const res = await fetch(CATALOG_URL)
if (!res.ok) throw new Error(`models.dev responded ${res.status}`)
const catalog = (await res.json()) as Record<string, CatalogProvider>

const out: Record<string, unknown> = {}
/** Model lists, keyed by provider — emitted to a separate lazy module. */
const modelOut: Record<string, unknown> = {}

for (const p of PROVIDERS) {
  const src = catalog[p.id]
  if (!src) {
    console.warn(`! ${p.id} missing from models.dev — skipped`)
    continue
  }

  const entries = Object.values(src.models)
    .filter(m => m.status !== 'deprecated')
    .sort((a, b) => (b.release_date ?? '').localeCompare(a.release_date ?? ''))
    .slice(0, p.limit ?? 400)

  const models = entries.map(m => {
    const input = m.modalities?.input ?? ['text']
    return {
      id: m.id,
      name: m.name,
      description: m.description ?? '',
      reasoning: !!m.reasoning,
      toolCalling: !!m.tool_call,
      vision: input.includes('image'),
      filePart: input.includes('pdf') || !!m.attachment,
      context: m.limit?.context ?? 0,
      maxOutput: m.limit?.output ?? 0,
      cost: m.cost
        ? {
            input: m.cost.input ?? 0,
            output: m.cost.output ?? 0,
            ...(m.cost.cache_read != null ? { cachedInput: m.cost.cache_read } : {}),
          }
        : undefined,
    }
  })

  out[p.id] = {
    id: p.id,
    name: p.name ?? src.name,
    kind: p.kind,
    api: p.api ?? src.api ?? '',
    keyLabel: p.keyLabel ?? 'API key',
    keyUrl: p.keyUrl ?? '',
    doc: src.doc ?? '',
    ...(p.headers ? { headers: p.headers } : {}),
    modelCount: models.length,
  }
  modelOut[p.id] = models
  console.log(`  ${p.id.padEnd(22)} ${models.length} models`)
}

const banner = `/**
 * GENERATED by \`scripts/sync-models-dev.ts\` from https://models.dev/api.json.
 * Do not edit by hand — re-run the script instead.
 *
 * This is the BYOK provider catalog: which providers a user can connect, and
 * the models each one offers. It carries metadata only. \`cost\` here is what
 * the *user* pays their provider — Siora never bills against it, because a
 * BYOK request costs Siora nothing.
 */
`

// Two modules on purpose. The provider summaries are tiny and render the
// settings list; the model lists are ~250 kB and are only needed once a
// provider is expanded, so they live in a module the UI imports dynamically.
writeFileSync(OUT, banner + `export const byokProviders = ${JSON.stringify(out, null, 2)} as const\n`)
writeFileSync(
  OUT_MODELS,
  banner + `export const byokProviderModels = ${JSON.stringify(modelOut, null, 2)} as const\n`,
)
console.log(`\nwrote ${OUT}`)
console.log(`wrote ${OUT_MODELS}`)
