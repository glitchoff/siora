/**
 * Provider factory.
 *
 * Every model in `lib/ai/model.ts` resolves to a language model here. All
 * models run on Cloudflare Workers AI; the map is keyed by slug so adding a
 * provider later never touches the chat route.
 */
import { createWorkersAI } from 'workers-ai-provider'
import { extractReasoningMiddleware, wrapLanguageModel } from 'ai'
import { getBindings } from '#/lib/bindings'
import { getModelOrDefault, type SioraModel } from './model.ts'

/** Cloudflare model IDs behind our slugs. */
const WORKERS_AI_MODELS: Record<string, string> = {
  'siora-cf-kimi-k2.6': '@cf/moonshotai/kimi-k2.6',
  'siora-cf-kimi-k2.7-code': '@cf/moonshotai/kimi-k2.7-code',
  'siora-cf-glm-4.7-flash': '@cf/zai-org/glm-4.7-flash',
  'siora-cf-zai-org-glm-5.2': '@cf/zai-org/glm-5.2',
  'siora-cf-zai-org-glm-5.3': '@cf/zai-org/glm-5.3',
  'siora-cf-zai-org-glm-5.3-flash': '@cf/zai-org/glm-5.3-flash',
  'siora-cf-deepseek-v4-flash-0731': '@cf/deepseek-ai/deepseek-v4-flash-0731',
  'siora-cf-deepseek-v4-pro-0813': '@cf/deepseek-ai/deepseek-v4-pro-0813',
  'siora-cf-deepseek-r1-distill-qwen-32b': '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b',
  'siora-cf-google-gemma-4-26b-a4b-it': '@cf/google/gemma-4-26b-a4b-it',
  'siora-cf-nemotron-3-120b-a12b': '@cf/nvidia/nemotron-3-120b-a12b',
  'siora-cf-llama-4-scout-17b-16e-instruct': '@cf/meta/llama-4-scout-17b-16e-instruct',
  'siora-cf-llama-3.2-1b-instruct': '@cf/meta/llama-3.2-1b-instruct',
  'siora-cf-llama-3.3-70b-instruct': '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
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
 * Workers AI streams reasoning as ` thinking… response` text rather than as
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
  const cfId = WORKERS_AI_MODELS[model.value]
  const workersAI = await getWorkersAI()
  const providerModel = workersAI(cfId)
  const languageModel = model.reasoningParseTag
    ? await withReasoningMiddleware(providerModel)
    : providerModel
  return { model, languageModel }
}