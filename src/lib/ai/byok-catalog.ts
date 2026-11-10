/**
 * BYOK provider catalog — client-safe, split by weight.
 *
 * Deliberately separate from `byok.ts`: this module holds only static metadata
 * (which providers exist, their models, key labels), so a client component can
 * import it without pulling in `node:crypto`, drizzle or `#/db`. Importing
 * `byok.ts` from a component would drag the DB stack into the browser bundle
 * and silently break the SPA (see `.memory/guide.md`).
 *
 * The provider summaries are ~4 kB and render the settings list directly. The
 * model lists are ~232 kB, so they live in a separate generated module that is
 * imported **dynamically**, only once a provider is expanded. Shipping them
 * statically put the whole catalog in the settings chunk for every visitor.
 */
import { byokProviders } from './providers.generated.ts'

export const BYOK_PREFIX = 'byok:'

export interface ByokCatalogModel {
  id: string
  name: string
  description: string
  reasoning: boolean
  toolCalling: boolean
  vision: boolean
  filePart: boolean
  context: number
  maxOutput: number
  cost?: { input: number; output: number; cachedInput?: number }
}

/** Provider metadata WITHOUT its model list — safe to import statically. */
export interface ByokProviderSummary {
  id: string
  name: string
  kind: 'openai-compatible' | 'openai' | 'anthropic' | 'google'
  api: string
  keyLabel: string
  keyUrl: string
  doc: string
  headers?: Record<string, string>
  modelCount: number
}

export interface ByokProviderDef extends Omit<ByokProviderSummary, 'modelCount'> {
  models: readonly ByokCatalogModel[]
}

/** The provider list for settings. Cheap — no model payload. */
export const providerSummaries: ByokProviderSummary[] = Object.values(
  byokProviders,
) as unknown as ByokProviderSummary[]

/** All model lists, loaded on demand. */
export async function loadProviderModels(): Promise<Record<string, readonly ByokCatalogModel[]>> {
  const { byokProviderModels } = await import('./provider-models.generated.ts')
  return byokProviderModels as unknown as Record<string, readonly ByokCatalogModel[]>
}

/** One provider's models, loaded on demand. */
export async function loadModelsFor(providerId: string): Promise<readonly ByokCatalogModel[]> {
  const all = await loadProviderModels()
  return all[providerId] ?? []
}

export function isByokSlug(slug: string | null | undefined): boolean {
  return !!slug && slug.startsWith(BYOK_PREFIX)
}

export function byokSlugFor(modelRowId: string): string {
  return BYOK_PREFIX + modelRowId
}

export function byokRowIdFromSlug(slug: string): string {
  return slug.slice(BYOK_PREFIX.length)
}
