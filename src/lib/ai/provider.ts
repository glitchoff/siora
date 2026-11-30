/**
 * Provider factory.
 *
 * Every model in `lib/ai/model.ts` resolves to a language model here. All
 * models run on Cloudflare Workers AI; the map is keyed by slug so adding a
 * provider later never touches the chat route.
 */
import { createWorkersAI } from 'workers-ai-provider'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createRetryable } from 'ai-retry'
import { extractReasoningMiddleware, wrapLanguageModel } from 'ai'
import type { LanguageModel } from 'ai'
import { getBindings } from '#/lib/bindings'
import {
  WORKERS_AI_MODELS_ENABLED,
  WORKERS_AI_HOSTED_SLUGS,
  assertWorkersAiEnabled,
} from './workers-ai-flag.ts'
import { getModelOrDefault, type SioraModel } from './model.ts'

/**
 * Cloudflare model IDs behind our slugs. These are the slugs
 * `WORKERS_AI_HOSTED_SLUGS` mirrors, and `workers-ai-flag.test.ts` fails if the
 * two drift apart.
 *
 * KEPT, NOT DELETED — Workers AI is off (`workers-ai-flag.ts`) because the
 * Cloudflare credits stop covering inference on 2026-12-01. The map stays so
 * flipping the flag back to true restores the catalog with no other edit.
 */
const WORKERS_AI_MODELS: Record<string, string> = {
  'siora-cf-glm-4.7-flash': '@cf/zai-org/glm-4.7-flash',
  'siora-cf-zai-org-glm-5.3': '@cf/zai-org/glm-5.3',
  'siora-cf-deepseek-v4.1-flash-1017': '@cf/deepseek-ai/deepseek-v4.1-flash-1017',
  'siora-cf-google-gemma-4-26b-a4b-it': '@cf/google/gemma-4-26b-a4b-it',
  'siora-cf-qwen3.8-27b': '@cf/qwen/qwen3.8-27b',
  'siora-cf-granite-4.0-h-micro': '@cf/ibm-granite/granite-4.0-h-micro',
  'siora-cf-llama-4-scout-17b-16e-instruct': '@cf/meta/llama-4-scout-17b-16e-instruct',
  'siora-cf-llama-3.2-1b-instruct': '@cf/meta/llama-3.2-1b-instruct',
  'siora-cf-llama-3.3-70b-instruct': '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
}

/** A Workers AI model handle, as returned by the provider factory. */
export type WorkersAIModel = ReturnType<ReturnType<typeof createWorkersAI>>

/**
 * AWS Bedrock Mantle — an OpenAI-compatible endpoint with the same wire shape as
 * Workers AI, authed with one bearer token. Ported from siora-chat's
 * `bedrockMantle`.
 *
 * Every id below was probed against the live endpoint (2026-10-17) and answered
 * a chat completion. Model ids that fail there are deliberately absent:
 * `anthropic.*` (Mantle serves Claude over the Anthropic Messages API, so it
 * rejects `/v1/chat/completions`), `openai.gpt-5.4` (not enabled on this
 * account), `nvidia.nemotron3-super-120b-a12b` and `qwen.qwen3-vl-235b-a22b`
 * (no such id — 404).
 */
const BEDROCK_BASE_URLS = {
  'us-east-1': 'https://bedrock-mantle.us-east-1.api.aws/v1',
  'ap-southeast-2': 'https://bedrock-mantle.ap-southeast-2.api.aws/v1',
} as const

type BedrockRegion = keyof typeof BEDROCK_BASE_URLS

/** Slug → Bedrock model id. */
const BEDROCK_MODELS: Record<string, { id: string; region: BedrockRegion }> = {
  'siora-cf-ministral-3-8b-instruct': {
    id: 'mistral.ministral-3-8b-instruct',
    region: 'us-east-1',
  },
  'siora-cf-mistral-large-3-675b-instruct': {
    id: 'mistral.mistral-large-3-675b-instruct',
    region: 'us-east-1',
  },
  'siora-devstral-2': { id: 'mistral.devstral-2-123b', region: 'us-east-1' },
  'siora-bed-magistral-small-2509': {
    id: 'mistral.magistral-small-2509',
    region: 'us-east-1',
  },
  'siora-glm-5': { id: 'zai.glm-5', region: 'us-east-1' },
  'siora-bed-glm-4.7': { id: 'zai.glm-4.7', region: 'us-east-1' },
  'siora-qwen-coder-next': { id: 'qwen.qwen3-coder-next', region: 'us-east-1' },
  'siora-qwen-3-next': {
    id: 'qwen.qwen3-next-80b-a3b-instruct',
    region: 'us-east-1',
  },
  'siora-bed-qwen3-32b': { id: 'qwen.qwen3-32b', region: 'us-east-1' },
  'siora-bed-qwen3-coder-480b': {
    id: 'qwen.qwen3-coder-480b-a35b-instruct',
    region: 'us-east-1',
  },
  'siora-bed-minimax-m2.5': { id: 'minimax.minimax-m2.5', region: 'us-east-1' },
  'siora-bed-minimax-m2.1': { id: 'minimax.minimax-m2.1', region: 'us-east-1' },
  'siora-bed-minimax-m2': { id: 'minimax.minimax-m2', region: 'us-east-1' },
  'siora-deepseek-v3.2': { id: 'deepseek.v3.2', region: 'us-east-1' },
  'siora-deepseek-v3.1': { id: 'deepseek.v3.1', region: 'us-east-1' },
  'siora-bed-kimi-k2.5': { id: 'moonshotai.kimi-k2.5', region: 'us-east-1' },
  'siora-bed-kimi-k2-thinking': {
    id: 'moonshotai.kimi-k2-thinking',
    region: 'us-east-1',
  },
  'siora-bed-gpt-oss-120b': { id: 'openai.gpt-oss-120b', region: 'us-east-1' },
  'siora-bed-gpt-oss-20b': { id: 'openai.gpt-oss-20b', region: 'us-east-1' },
  'siora-bed-gemma-3-27b-it': { id: 'google.gemma-3-27b-it', region: 'us-east-1' },
  'siora-bed-gemma-3-12b-it': { id: 'google.gemma-3-12b-it', region: 'us-east-1' },
  'siora-bed-nemotron-nano-3-30b': {
    id: 'nvidia.nemotron-nano-3-30b',
    region: 'us-east-1',
  },
  'siora-bed-palmyra-vision-7b': {
    id: 'writer.palmyra-vision-7b',
    region: 'us-east-1',
  },
}

/**
 * Slugs whose model also exists on Workers AI: Mantle stays primary and Workers
 * AI backs it up through `ai-retry`, so one provider having a bad day — or a
 * token expiring — can't take the model down. Same pattern as siora-chat's
 * `createRetryable`.
 */
const BEDROCK_WORKERS_AI_FALLBACK: Record<string, string> = {
  // The title model must stay alive: it runs on every new thread. Llama 3.2 1B
  // is deprecated on 2026-11-20 (TICKET-081), so the standby is Granite 4.0
  // Micro — the cheapest surviving model on Workers AI.
  'siora-cf-ministral-3-8b-instruct': '@cf/ibm-granite/granite-4.0-h-micro',
}

/**
 * Slugs whose model also exists on Bedrock Mantle: Workers AI stays primary and
 * Mantle backs it up through `ai-retry`, so one provider having a bad day — or
 * a token expiring — can't take the model down.
 */
const WORKERS_AI_BEDROCK_FALLBACK: Record<string, { id: string; region: BedrockRegion }> = {
  // GLM 4.7 Flash is a free model on Workers AI; Mantle is a warm standby for
  // the same physical model.
  'siora-cf-glm-4.7-flash': { id: 'zai.glm-4.7-flash', region: 'us-east-1' },
}

let cachedWorkersAI: ReturnType<typeof createWorkersAI> | null = null

/**
 * Returns the cached Workers AI provider instance (binding first, then explicit
 * credentials). Exported so sibling modules — e.g. the embedding catalog — can
 * build non-language models off the same provider.
 */
export async function getWorkersAI() {
  // Hard flag: with Workers AI disabled, no call of any kind — language model,
  // embedding, rerank — may reach Cloudflare inference. This is the choke point
  // for every Workers AI path in the app, so the guard lives here too.
  assertWorkersAiEnabled('getWorkersAI')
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
 *
 * Uses the PLAIN middleware (no `startWithReasoning`), matching siora-chat.
 * `startWithReasoning` makes the middleware begin in reasoning mode and consume
 * everything up to the first closing tag as reasoning — so if a model doesn't
 * actually open with ` thinking` (or the tag is missing/malformed), the real
 * answer is swallowed as "reasoning" and the user sees no answer, only
 * reasoning. Plain middleware only treats text as reasoning once it sees an
 * opening tag, which is correct for DeepSeek / GLM / R1 that tag their thinking.
 */
async function withReasoningMiddleware(
  model: Parameters<typeof wrapLanguageModel>[0]['model'],
  tagName: string,
) {
  return wrapLanguageModel({
    model,
    middleware: extractReasoningMiddleware({ tagName }),
  })
}

const cachedBedrock: Partial<Record<BedrockRegion, ReturnType<typeof createOpenAICompatible>>> = {}

/** Bedrock Mantle client for a region, cached. Shares the Workers AI wire shape. */
async function getBedrockMantle(region: BedrockRegion) {
  const cached = cachedBedrock[region]
  if (cached) return cached
  const bindings = await getBindings()
  const provider = createOpenAICompatible({
    name: `bedrock-mantle-${region}`,
    apiKey: bindings.AWS_BEARER_TOKEN_BEDROCK ?? '',
    baseURL: BEDROCK_BASE_URLS[region],
    headers: { 'OpenAI-Project': 'default' },
    // Without this the stream carries no token counts, so every step settled at
    // zero usage: the usage panel showed 0 tokens and billing refunded the whole
    // reserve, leaving netSpend negative.
    includeUsage: true,
  })
  cachedBedrock[region] = provider
  return provider
}

export interface ResolvedModel {
  /** The catalog entry — capabilities, defaults, pricing. */
  model: SioraModel
  /** Ready-to-use language model with reasoning tags parsed. */
  languageModel: LanguageModel
  /** True when the model runs on the user's own key — never billed. */
  byok?: boolean
}

/**
 * Resolves a slug to a language model. Unknown or missing slugs fall back to
 * the default model rather than erroring, so a stale client can't break chat.
 *
 * Bedrock Mantle slugs resolve through `BEDROCK_MODELS` (optionally wrapped in
 * an `ai-retry` fallback to their Workers AI twin); everything else runs on
 * Workers AI.
 *
 * `byok:` slugs are delegated to `lib/ai/byok.ts`, which owns user keys and
 * registered models. They get no fallback on purpose — a fallback would move
 * the cost back onto Siora, which is what BYOK exists to prevent.
 */
export async function resolveLanguageModel(
  slug: string | null | undefined,
  userId?: string | null,
): Promise<ResolvedModel> {
  // `byok:` slugs belong to a user's own key. The module is imported lazily
  // because it pulls in drizzle and the provider SDKs, none of which may reach
  // the client bundle.
  if (slug?.startsWith('byok:')) {
    const { resolveByokForUser } = await import('./byok.ts')
    return resolveByokForUser(slug, userId)
  }

  const model = getModelOrDefault(slug)

  // Belt and braces: the catalog filter in model.ts already removes these
  // slugs, so this should be unreachable — but if a slug ever finds its way
  // back into the catalog while the flag is off, this throws instead of
  // silently billing. A Workers-AI-hosted model must never resolve.
  if (!WORKERS_AI_MODELS_ENABLED && WORKERS_AI_HOSTED_SLUGS.has(model.value)) {
    assertWorkersAiEnabled(`resolveLanguageModel(${model.value})`)
  }

  let base: LanguageModel
  const bedrock = BEDROCK_MODELS[model.value]
  if (bedrock) {
    const mantle = await getBedrockMantle(bedrock.region)
    const primary = mantle(bedrock.id) as unknown as LanguageModel
    const fallbackCfId = BEDROCK_WORKERS_AI_FALLBACK[model.value]
    if (fallbackCfId && WORKERS_AI_MODELS_ENABLED) {
      const workersAI = await getWorkersAI()
      // `ai-retry`'s generics key off a single concrete model family; primary
      // and fallback here are two different SDK provider impls, so the pair is
      // passed through an untyped door.
      const retryable = createRetryable as unknown as (o: {
        model: unknown
        retries: unknown[]
      }) => LanguageModel
      base = retryable({ model: primary, retries: [workersAI(fallbackCfId)] })
    } else {
      base = primary
    }
  } else {
    const cfId = WORKERS_AI_MODELS[model.value]
    const workersAI = await getWorkersAI()
    const primary = workersAI(cfId) as unknown as LanguageModel

    // Workers AI primary, Bedrock Mantle fallback (e.g. GLM 4.7 Flash).
    const bedrockFallback = WORKERS_AI_BEDROCK_FALLBACK[model.value]
    if (bedrockFallback) {
      const mantle = await getBedrockMantle(bedrockFallback.region)
      const retryable = createRetryable as unknown as (o: {
        model: unknown
        retries: unknown[]
      }) => LanguageModel
      base = retryable({ model: primary, retries: [mantle(bedrockFallback.id)] })
    } else {
      base = primary
    }
  }

  const languageModel = model.reasoningParseTag
    ? await withReasoningMiddleware(base as never, model.reasoningParseTag)
    : base
  return { model, languageModel: languageModel as LanguageModel }
}