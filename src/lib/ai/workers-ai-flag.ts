/**
 * HARD FEATURE FLAG — Cloudflare Workers AI access.
 *
 * From 2026-12-01 the Cloudflare startup credits stop covering Workers AI
 * inference. Every call after that is a real bill, and the bill cannot be
 * paid. When this flag is false, NO Workers AI call is possible anywhere in
 * the app:
 *
 *   - no Workers-AI-hosted chat model appears in the picker,
 *   - no request for one is resolvable by the chat API (or the guest stream,
 *     the DO, title generation, or a retry fallback),
 *   - embeddings and reranking — which run on Workers AI — throw rather
 *     than bill.
 *
 * This file is the single source of truth for that decision. The flag is not
 * configurable at runtime, not overridable by env. Enforcement points:
 *
 *   - `model.ts`             — the chat catalog (no slug, no fallback)
 *   - `provider.ts`          — `getWorkersAI` (every AI SDK path), `AI.run`
 *   - `embedding-models.ts`  — `getEmbeddingModel`
 *   - `reranker-models.ts`   — `rerankDocuments`
 *   - `image-models.ts`      — `generateImageAsset` (direct `AI.run`)
 *   - `decision-provider.ts` — `runDecision` / `runClairic` (direct `AI.run`)
 *
 * The playground routes expose those catalogs to admins only; they throw the
 * same error rather than reaching Cloudflare.
 *
 * Models served through AWS Bedrock Mantle are unaffected — that is a
 * different bill and a different decision. Only the Cloudflare path dies.
 */

/**
 * The switch. False = Workers AI is dead everywhere.
 * Flipping this to true restores the full Cloudflare model catalog.
 */
export const WORKERS_AI_MODELS_ENABLED = false

/**
 * Chat-model slugs whose serving is Workers AI (the keys of
 * `WORKERS_AI_MODELS` in provider.ts, mirrored here so `model.ts` can filter
 * the catalog without importing provider.ts — provider.ts imports model.ts,
 * so the set lives in this neutral file to avoid a cycle).
 *
 * When the flag is false these slugs are removed from the catalog entirely:
 * `getModelBySlug` cannot find them, the picker cannot list them, and no API
 * path can resolve them.
 *
 * Kept in sync with `WORKERS_AI_MODELS` in provider.ts — the models stay
 * defined there so flipping the flag back restores them. The test fails if a
 * `@cf/` entry is added without being mirrored here.
 */
export const WORKERS_AI_HOSTED_SLUGS: ReadonlySet<string> = new Set([
  'siora-cf-glm-4.7-flash',
  'siora-cf-zai-org-glm-5.3',
  'siora-cf-deepseek-v4.1-flash-1017',
  'siora-cf-google-gemma-4-26b-a4b-it',
  'siora-cf-qwen3.8-27b',
  'siora-cf-granite-4.0-h-micro',
  'siora-cf-llama-4-scout-17b-16e-instruct',
  'siora-cf-llama-3.2-1b-instruct',
  'siora-cf-llama-3.3-70b-instruct',
])

/**
 * Hard guard. Throws when Workers AI is off — never returns, never falls
 * back, never bills. Every code path that would hand a Workers AI model to
 * the AI SDK must pass through this first.
 */
export function assertWorkersAiEnabled(what: string): void {
  if (!WORKERS_AI_MODELS_ENABLED) {
    throw new Error(
      `[workers-ai-flag] Workers AI is disabled (${what}). ` +
        'Cloudflare inference is a paid bill from 2026-12-01 and must not be called.',
    )
  }
}
