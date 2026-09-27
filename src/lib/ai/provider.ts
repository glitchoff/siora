/**
 * Provider factory.
 *
 * Every model in `lib/ai/model.ts` resolves to a language model here. One
 * provider today (Cloudflare Workers AI); the map is keyed by slug so adding a
 * provider later never touches the chat route.
 */
import { createWorkersAI } from 'workers-ai-provider'
import { extractReasoningMiddleware, wrapLanguageModel } from 'ai'
import { getBindings } from '#/lib/bindings'
import { getModelOrDefault, type SioraModel } from './model.ts'

/** Cloudflare model IDs behind our slugs. */
const WORKERS_AI_MODELS: Record<string, string> = {
  'siora-cf-deepseek-v4-flash-0731': '@cf/deepseek-ai/deepseek-v4-flash-0731',
}

/** A Workers AI model handle, as returned by the provider factory. */
export type WorkersAIModel = ReturnType<ReturnType<typeof createWorkersAI>>

let cachedWorkersAI: ReturnType<typeof createWorkersAI> | null = null

async function getWorkersAI() {
  if (cachedWorkersAI) return cachedWorkersAI
  const bindings = await getBindings()
  // Prefer the AI binding: it needs no credentials, so it cannot drift or
  // arrive malformed. Fall back to explicit credentials where the binding is
  // unavailable (plain Node, outside wrangler).
  cachedWorkersAI = bindings.AI
    ? createWorkersAI({ binding: bindings.AI })
    : createWorkersAI({
        accountId: bindings.CLOUDFLARE_ACCOUNT_ID ?? '',
        apiKey: bindings.CLOUDFLARE_WORKERS_AI_API_KEY ?? '',
      })
  return cachedWorkersAI
}

/**
 * Workers AI streams reasoning as `<think>…</think>` text rather than as
 * reasoning parts, so the tags are lifted into proper reasoning parts before
 * they reach the client. Needed by every model that declares
 * `reasoningParseTag`.
 */
async function withReasoningMiddleware(model: WorkersAIModel) {
  return wrapLanguageModel({
    model,
    middleware: extractReasoningMiddleware({ tagName: 'think' }),
  })
}

export interface ResolvedModel {
  /** The catalog entry — capabilities, defaults, pricing. */
  model: SioraModel
  /** Ready-to-use language model with reasoning tags parsed. */
  languageModel: WorkersAIModel | Awaited<ReturnType<typeof withReasoningMiddleware>>
}

/**
 * Resolves a slug to a language model. Unknown or missing slugs fall back to
 * the default model rather than erroring, so a stale client can't break chat.
 */
export async function resolveLanguageModel(slug: string | null | undefined): Promise<ResolvedModel> {
  const model = getModelOrDefault(slug)
  const workersAI = await getWorkersAI()
  const providerModel = workersAI(WORKERS_AI_MODELS[model.value])
  const languageModel = model.reasoningParseTag
    ? await withReasoningMiddleware(providerModel)
    : providerModel
  return { model, languageModel }
}
