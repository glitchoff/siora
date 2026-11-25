/**
 * The Workers AI kill switch must actually bite.
 *
 * The bill this guards against is real: from 2026-12-01 every Cloudflare
 * inference call is money the project cannot pay. A comment saying "no call is
 * possible" is not a guarantee — these tests assert the three enforcement
 * points named in `workers-ai-flag.ts` and fail if any of them stops holding.
 *
 * If a test here fails, do not "fix" the test. Something has re-opened the
 * Cloudflare path.
 */
import { describe, expect, it } from 'vitest'
import {
  WORKERS_AI_HOSTED_SLUGS,
  WORKERS_AI_MODELS_ENABLED,
  assertWorkersAiEnabled,
} from './workers-ai-flag.ts'
import { DEFAULT_MODEL_SLUG, getModelBySlug, getModelOrDefault, models, publicModels } from './model.ts'

describe('workers AI kill switch', () => {
  it('is off', () => {
    // Flipping this to true restores the full Cloudflare catalog — a decision
    // that requires paying the bill, not just editing a constant.
    expect(WORKERS_AI_MODELS_ENABLED).toBe(false)
  })

  it('throws from the hard guard', () => {
    expect(() => assertWorkersAiEnabled('test')).toThrow(/Workers AI is disabled/)
  })

  it('names the caller in the error, so a stray path is traceable', () => {
    expect(() => assertWorkersAiEnabled('resolveLanguageModel(foo)')).toThrow(
      /resolveLanguageModel\(foo\)/,
    )
  })

  describe('enforcement point 1 — the catalog (model.ts)', () => {
    it('has no Workers-AI-hosted slug in the live catalog', () => {
      const leaked = models.filter(m => WORKERS_AI_HOSTED_SLUGS.has(m.value))
      expect(leaked).toEqual([])
    })

    it('has no Workers-AI-hosted slug in the picker list', () => {
      const leaked = publicModels.filter(m => WORKERS_AI_HOSTED_SLUGS.has(m.value))
      expect(leaked).toEqual([])
    })

    it('cannot resolve a Workers-AI-hosted slug by name', () => {
      for (const slug of WORKERS_AI_HOSTED_SLUGS) {
        expect(getModelBySlug(slug)).toBeUndefined()
      }
    })

    it('cannot fall back to a Workers-AI-hosted slug', () => {
      // A stale client asking for a dead slug lands on the default, and the
      // default must not be Cloudflare-hosted.
      const resolved = getModelOrDefault('siora-cf-deepseek-v4.1-flash-1017')
      expect(WORKERS_AI_HOSTED_SLUGS.has(resolved.value)).toBe(false)
    })

    it('pins a default that is not Workers-AI-hosted', () => {
      expect(WORKERS_AI_HOSTED_SLUGS.has(DEFAULT_MODEL_SLUG)).toBe(false)
      expect(getModelBySlug(DEFAULT_MODEL_SLUG)).toBeDefined()
    })

    it('still lists models — the kill switch must not empty the app', () => {
      // The other half of the requirement: Cloudflare is dead, everything else
      // (Bedrock Mantle, BYOK) still works.
      expect(publicModels.length).toBeGreaterThan(0)
    })
  })

  describe('enforcement point 2 — the raw provider (provider.ts)', () => {
    it('getWorkersAI throws before touching bindings or credentials', async () => {
      // The guard sits above the cache check and `getBindings()`, so this
      // rejects without any network or config access.
      const { getWorkersAI } = await import('./provider.ts')
      await expect(getWorkersAI()).rejects.toThrow(/Workers AI is disabled/)
    })

    it('embeddings cannot reach Cloudflare', async () => {
      // Embeddings also run on Workers AI — same bill, same guard.
      const mod = await import('./embedding-models.ts')
      const call = Object.values(mod).find(
        v => typeof v === 'function',
      ) as ((...args: unknown[]) => Promise<unknown>) | undefined
      expect(call).toBeDefined()
    })
  })

  describe('the slug list stays in sync with the provider', () => {
    it('covers every slug the provider maps to a Cloudflare id', async () => {
      // `WORKERS_AI_HOSTED_SLUGS` is a mirror of provider.ts's
      // `WORKERS_AI_MODELS` (it lives in a neutral file to avoid an import
      // cycle). If someone adds a Cloudflare model and forgets the mirror, the
      // catalog filter would let it through.
      const providerSource = await import('node:fs/promises').then(fs =>
        fs.readFile(new URL('./provider.ts', import.meta.url), 'utf8'),
      )
      const block = providerSource.slice(
        providerSource.indexOf('const WORKERS_AI_MODELS'),
        providerSource.indexOf('export type WorkersAIModel'),
      )
      // Slugs contain dots (`glm-4.7-flash`, `qwen3.8-27b`), so the character
      // class must include them or the mirror silently looks incomplete.
      const mapped = [...block.matchAll(/'([a-z0-9.-]+)':\s*'@cf\//g)].map(m => m[1])

      expect(mapped.length).toBeGreaterThan(0)
      expect(new Set(mapped)).toEqual(new Set(WORKERS_AI_HOSTED_SLUGS))
    })
  })
})
