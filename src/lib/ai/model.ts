/**
 * Model catalog.
 *
 * One entry per selectable model. Everything the UI needs to *show* a model
 * (label, logo, capabilities, context window, reasoning efforts) and
 * everything the server needs to *price* it lives on the same record, so a
 * model can never be listed in the picker without a price or vice versa.
 *
 * Pricing is USD per 1M tokens, validated against Cloudflare's Workers AI
 * rate card and the models.dev catalog. Cloudflare bills reasoning tokens at
 * the output rate, so `pricing.reasoning` repeats `output` for reasoning
 * models.
 */

export interface SioraModelCapabilities {
  /** Model accepts native image parts inline. */
  vision: boolean
  /** Model exposes a reasoning effort control. */
  reasoning: boolean
  toolCalling: boolean
  /** Model accepts native non-image file parts inline. */
  filePart: boolean
  /** Model accepts PDF uploads (UI badge). */
  pdf: boolean
}

export interface SioraModelDefaults {
  temperature: number
  maxTokens: number
  contextWindow: number
}

/**
 * USD per 1M tokens. `cachedInput` is the discounted rate for prompt tokens
 * the provider serves from cache. `reasoning` is the rate for reasoning
 * tokens; providers that bill reasoning at the output rate just repeat
 * `output` here so cost math never has to special-case them.
 */
export interface SioraModelPricing {
  input: number
  output: number
  cachedInput?: number
  reasoning?: number
}

/**
 * A selectable reasoning-effort value, shown as rows in the reasoning picker.
 *
 * `id` is the provider-native value (sent as streamText's `reasoning`), with
 * `""` reserved for "Auto" — the provider's own default depth.
 */
export interface SioraModelVariant {
  /** Effort value — persisted in localStorage and sent as `reasoning`. */
  id: string
  /** Short label shown on the badge, e.g. "Auto", "High". */
  label: string
  /** Longer copy for the picker/tooltip. */
  description?: string
}

export type SioraModelTier = 'free' | 'pro' | 'max'

export interface SioraModel {
  /** Stable slug — the wire identifier used in API bodies and localStorage. */
  value: string
  label: string
  description: string
  /** Human-readable provider name, e.g. "Cloudflare", "DeepSeek". */
  provider: string
  /** Lowercase provider ID, matching the logo slug in `assets/logos`. */
  providerId: string
  /** Plan tier gating for the model selector (defaults to free). */
  tier?: SioraModelTier
  /** High-demand wildcard model (throughput may vary). */
  wildcard?: boolean
  /** Hide from the model selector (internal/utility models). */
  internal?: boolean
  /** Hide from the model selector but still usable server-side. */
  disabled?: boolean
  isNew?: boolean
  /** Reasoning emitted as ` thinking… response` tags in the text stream. */
  reasoningParseTag?: string
  capabilities: SioraModelCapabilities
  defaults: SioraModelDefaults
  pricing: SioraModelPricing
  /**
   * Provider-native reasoning efforts this model supports, e.g.
   * `["none", "low", "high", "max"]`. Absent = no effort control and the
   * model runs at its default depth.
   */
  reasoningEfforts?: string[]
}

export const models: SioraModel[] = [
  // ── Free tier ──────────────────────────────────────────────────────────────
  {
    value: "siora-cf-kimi-k2.6",
    label: "Kimi K2.6",
    description: "Moonshot's frontier MoE agentic reasoning model",
    provider: "MoonShot",
    providerId: "moonshotai",
    tier: "pro",
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 8192, contextWindow: 262144 },
    pricing: {
      input: 0.95,
      output: 4.0,
      cachedInput: 0.16,
      reasoning: 4.0,
    },
    reasoningEfforts: ["none", "high"],
  },
  {
    value: "siora-cf-glm-4.7-flash",
    label: "GLM 4.7 Flash",
    description: "Zhipu AI's fast reasoning model",
    provider: "Zhipu AI",
    providerId: "zai",
    tier: "pro",
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 8192, contextWindow: 131072 },
    pricing: {
      input: 0.06,
      output: 0.4,
      reasoning: 0.4,
    },
    reasoningEfforts: ["none", "low"],
  },

  // ── Pro tier ───────────────────────────────────────────────────────────────
  {
    value: "siora-cf-deepseek-v4-flash-0731",
    label: "DeepSeek V4 Flash",
    description:
      "Official DeepSeek-V4-Flash release with enhanced agentic capabilities",
    provider: "Cloudflare",
    providerId: "deepseek",
    isNew: true,
    tier: "free",
    reasoningParseTag: "think",
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 8192, contextWindow: 1310720 },
    pricing: {
      input: 0.44,
      output: 1.32,
      cachedInput: 0.014,
      reasoning: 1.32,
    },
    reasoningEfforts: ["none", "low", "high", "max"],
  },
  {
    value: "siora-cf-deepseek-v4-pro-0813",
    label: "DeepSeek V4 Pro",
    description:
      "Frontier reasoning model with 1M context and enhanced agentic capabilities",
    provider: "Cloudflare",
    providerId: "deepseek",
    isNew: true,
    tier: "pro",
    reasoningParseTag: "think",
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 8192, contextWindow: 1048576 },
    pricing: {
      input: 1.32,
      output: 3.96,
      cachedInput: 0.044,
      reasoning: 3.96,
    },
    reasoningEfforts: ["none", "low", "high", "max"],
  },
  {
    value: "siora-cf-deepseek-r1-distill-qwen-32b",
    label: "DeepSeek R1 Distill Qwen 32B",
    description: "Reasoning model distilled on Qwen architecture",
    provider: "DeepSeek",
    providerId: "deepseek",
    tier: "pro",
    reasoningParseTag: "think",
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: false,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.6, maxTokens: 80000, contextWindow: 80000 },
    pricing: {
      input: 0.497,
      output: 4.881,
      reasoning: 4.881,
    },
  },
  {
    value: "siora-cf-google-gemma-4-26b-a4b-it",
    label: "Gemma 4 26B",
    description: "Google MoE model optimized for chat, reasoning, and vision",
    provider: "Google",
    providerId: "google",
    isNew: true,
    tier: "pro",
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 16384, contextWindow: 256000 },
    pricing: {
      input: 0.1,
      output: 0.3,
      reasoning: 0.3,
    },
    reasoningEfforts: ["none", "high"],
  },
  {
    value: "siora-cf-nemotron-3-120b-a12b",
    label: "Nemotron 3 120B",
    description: "NVIDIA hybrid MoE model for multi-agent tasks",
    provider: "NVIDIA",
    providerId: "nvidia",
    isNew: true,
    tier: "pro",
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 8192, contextWindow: 256000 },
    pricing: {
      input: 0.5,
      output: 1.5,
      reasoning: 1.5,
    },
    reasoningEfforts: ["none", "low", "medium", "high"],
  },
  {
    value: "siora-cf-llama-4-scout-17b-16e-instruct",
    label: "Llama 4 Scout",
    description: "Meta's native multimodal Mixture of Experts model",
    provider: "Meta",
    providerId: "llama",
    isNew: true,
    tier: "pro",
    capabilities: {
      vision: true,
      reasoning: false,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 16384, contextWindow: 131000 },
    pricing: {
      input: 0.27,
      output: 0.85,
    },
  },
  {
    // Internal: never offered in the picker. Sole consumer is
    // `lib/ai/title.ts`, which needs a cheap fast model for the one AI call
    // that runs on every new chat. Kept out of `publicModels` on purpose so it
    // can't be selected (or billed) as a chat model.
    value: "siora-cf-llama-3.2-1b-instruct",
    label: "Llama 3.2 1B",
    description: "Tiny instruct model — title generation only",
    provider: "Meta",
    providerId: "llama",
    internal: true,
    capabilities: {
      vision: false,
      reasoning: false,
      toolCalling: false,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 4096, contextWindow: 128000 },
    pricing: {
      input: 0.02,
      output: 0.04,
    },
  },
  {
    value: "siora-cf-llama-3.3-70b-instruct",
    label: "Llama 3.3 70B",
    description: "Meta's flagship high-performance instruction-following model",
    provider: "Meta",
    providerId: "llama",
    tier: "pro",
    capabilities: {
      vision: false,
      reasoning: false,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 8192, contextWindow: 24000 },
    pricing: {
      input: 0.293,
      output: 2.253,
    },
  },
  {
    value: "siora-cf-zai-org-glm-5.2",
    label: "GLM 5.2",
    description: "Z.ai's flagship agentic coding model",
    provider: "Zhipu AI",
    providerId: "zai",
    isNew: true,
    tier: "pro",
    reasoningParseTag: "think",
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 8192, contextWindow: 262144 },
    pricing: {
      input: 1.4,
      output: 4.4,
      cachedInput: 0.26,
      reasoning: 4.4,
    },
    reasoningEfforts: ["none", "high", "max"],
  },
  {
    value: "siora-cf-zai-org-glm-5.3",
    label: "GLM 5.3",
    description: "Z.ai's flagship agentic coding model with 1M context",
    provider: "Zhipu AI",
    providerId: "zai",
    isNew: true,
    tier: "pro",
    reasoningParseTag: "think",
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 8192, contextWindow: 1310720 },
    pricing: {
      input: 1.4,
      output: 4.4,
      cachedInput: 0.26,
      reasoning: 4.4,
    },
    reasoningEfforts: ["low", "high", "max"],
  },
  {
    value: "siora-cf-zai-org-glm-5.3-flash",
    label: "GLM 5.3 Flash",
    description: "Zhipu AI's natively multimodal flash model with 1M context",
    provider: "Zhipu AI",
    providerId: "zai",
    isNew: true,
    tier: "free",
    reasoningParseTag: "think",
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 8192, contextWindow: 1310720 },
    pricing: {
      input: 0.15,
      output: 0.5,
      cachedInput: 0.03,
      reasoning: 0.5,
    },
    reasoningEfforts: ["low", "high", "max"],
  },
  {
    value: "siora-cf-kimi-k2.7-code",
    label: "Kimi K2.7 Code",
    description:
      "Moonshot's 1T parameter frontier model with vision, reasoning, and agentic tool use",
    provider: "MoonShot",
    providerId: "moonshotai",
    isNew: true,
    tier: "pro",
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
      filePart: false,
      pdf: false,
    },
    defaults: { temperature: 0.7, maxTokens: 8192, contextWindow: 262144 },
    pricing: {
      input: 0.95,
      output: 4.0,
      cachedInput: 0.19,
      reasoning: 4.0,
    },
  },
]

/** Models the user may pick — excludes internal/disabled entries. */
export const publicModels: SioraModel[] = models.filter(
  m => !m.internal && !m.disabled,
)

/** Models available on the free tier (any user, no subscription). */
export const freeModels: SioraModel[] = publicModels.filter(m => (m.tier ?? 'free') === 'free')

/**
 * The default model when none is named — always a FREE model, so a free/anon
 * user never lands on a locked Pro model by default.
 */
export const DEFAULT_MODEL_SLUG = freeModels[0]?.value ?? publicModels[0].value

export function getModelBySlug(slug: string | null | undefined): SioraModel | undefined {
  if (!slug) return undefined
  return models.find(m => m.value === slug)
}

export function getPublicModelBySlug(slug: string | null | undefined): SioraModel | undefined {
  if (!slug) return undefined
  return publicModels.find(m => m.value === slug)
}

/** Same as `getModelBySlug`, falling back to the default (free) model. */
export function getModelOrDefault(slug: string | null | undefined): SioraModel {
  return getModelBySlug(slug) ?? freeModels[0] ?? publicModels[0]
}

/**
 * Rows for the reasoning picker, derived from the model's `reasoningEfforts`.
 * "Auto" is always first and maps to the provider's own default.
 */
export function getModelVariants(model: SioraModel): SioraModelVariant[] {
  const auto: SioraModelVariant = {
    id: "",
    label: "Auto",
    description: "Let the model pick its own reasoning depth",
  }
  if (!model.reasoningEfforts?.length) return [auto]

  const labels: Record<string, string> = {
    none: "None",
    low: "Low",
    medium: "Medium",
    high: "High",
    xhigh: "Extra high",
    max: "Max",
  }
  return [
    auto,
    ...model.reasoningEfforts.map(id => ({
      id,
      label: labels[id] ?? id,
    })),
  ]
}

/**
 * The effort to apply for a model: the user's pick when the model supports it,
 * otherwise the model's own default. `""` means provider default.
 */
export function resolveReasoningEffort(
  model: SioraModel,
  requested: string | null | undefined,
): string | undefined {
  if (!model.capabilities.reasoning) return undefined
  if (!requested) return undefined
  if (!model.reasoningEfforts?.includes(requested)) return undefined
  return requested
}

/** Category bucket for daily-token limits. Not enforced in this port. */
export type ModelCategory = 'base' | 'reasoning' | 'vision'

const MODEL_CATEGORY_MAP: Record<string, ModelCategory> = {}

export function getModelCategory(modelId: string): ModelCategory {
  return MODEL_CATEGORY_MAP[modelId] ?? 'base'
}

/** Models anonymous guests may use. This port has no anon chat branch. */
export const ANON_ALLOWED_MODELS: readonly string[] = publicModels
  .filter((m) => (m.tier ?? 'free') === 'free')
  .map((m) => m.value)

export const ANON_DEFAULT_MODEL = ANON_ALLOWED_MODELS[0] ?? publicModels[0]?.value

/** Curated display order for the selector. Empty = catalog order. */
export const MODEL_SORT_ORDER: Record<string, number> = {
  // Free tier
  "siora-cf-kimi-k2.6": 10,
  "siora-cf-glm-4.7-flash": 20,
  // Pro tier
  "siora-cf-zai-org-glm-5.3-flash": 10,
  "siora-cf-zai-org-glm-5.3": 15,
  "siora-cf-zai-org-glm-5.2": 20,
  "siora-cf-deepseek-v4-pro-0813": 30,
  "siora-cf-deepseek-v4-flash-0731": 40,
  "siora-cf-google-gemma-4-26b-a4b-it": 50,
  "siora-cf-nemotron-3-120b-a12b": 60,
  "siora-cf-llama-4-scout-17b-16e-instruct": 70,
  "siora-cf-llama-3.3-70b-instruct": 80,
  "siora-cf-deepseek-r1-distill-qwen-32b": 90,
  "siora-cf-kimi-k2.7-code": 100,
}