/**
 * Model catalog.
 *
 * One entry per selectable model. Everything the UI needs to *show* a model
 * (label, logo, capabilities, context window, reasoning efforts) and
 * everything the server needs to *price* it lives on the same record, so a
 * model can never be listed in the picker without a price or vice versa.
 *
 * Pricing is USD per 1M tokens, straight from the provider's rate card.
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

export interface SioraModel {
  /** Stable slug — the wire identifier used in API bodies and localStorage. */
  value: string
  label: string
  description: string
  /** Human-readable provider name, e.g. "Cloudflare", "DeepSeek". */
  provider: string
  /** Lowercase provider ID, matching the logo slug in `assets/logos`. */
  providerId: string
  /** Hide from the model selector (internal/utility models). */
  internal?: boolean
  /** Hide from the model selector but still usable server-side. */
  disabled?: boolean
  isNew?: boolean
  /** Reasoning emitted as `<think>…</think>` tags in the text stream. */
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
  {
    value: "siora-cf-deepseek-v4-flash-0731",
    label: "DeepSeek V4 Flash 0731",
    description:
      "Official DeepSeek-V4-Flash release with enhanced agentic capabilities",
    provider: "Cloudflare",
    providerId: "deepseek",
    isNew: true,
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
      input: 0.44,
      output: 1.32,
      cachedInput: 0.014,
      // Cloudflare bills reasoning tokens at the output rate.
      reasoning: 1.32,
    },
    reasoningEfforts: ["none", "low", "high"],
  },
]

/** Models the user may pick — excludes internal/disabled entries. */
export const publicModels: SioraModel[] = models.filter(
  m => !m.internal && !m.disabled,
)

/** The model used when a request names none, or names one we don't have. */
export const DEFAULT_MODEL_SLUG = publicModels[0].value

export function getModelBySlug(slug: string | null | undefined): SioraModel | undefined {
  if (!slug) return undefined
  return models.find(m => m.value === slug)
}

export function getPublicModelBySlug(slug: string | null | undefined): SioraModel | undefined {
  if (!slug) return undefined
  return publicModels.find(m => m.value === slug)
}

/** Same as `getModelBySlug`, falling back to the default model. */
export function getModelOrDefault(slug: string | null | undefined): SioraModel {
  return getModelBySlug(slug) ?? publicModels[0]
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
