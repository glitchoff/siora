/**
 * Model-usage → credit cost math.
 *
 * Pricing comes from the model catalog (`#/lib/ai/model.ts`), which holds USD
 * per 1M tokens. The user-facing credit cost is that USD cost, marked up and
 * converted at the fiat credit rate.
 *
 * The 7% markup (`MARKUP`) is the revenue on every model call. The fiat rate
 * (`CREDITS_PER_USD`) converts USD → credits. `SAFETY_BUFFER` is a refundable
 * worst-case margin applied at reservation only (never to settlement).
 */
import type { SioraModel, SioraModelPricing } from '#/lib/ai/model.ts'
import { MARKUP, CREDITS_PER_USD, SAFETY_BUFFER, MAX_RESERVE_OUTPUT_TOKENS } from './config.ts'

/** Actual per-step usage reported by the provider (Workers AI). */
export interface StepUsage {
  /** Total prompt tokens sent this step. */
  inputTokens: number
  /** Prompt tokens served from cache (billed at the discounted rate). */
  cacheReadTokens: number
  /** Completion tokens generated this step. */
  outputTokens: number
}

/** USD cost of the actual usage for one step, before markup/credit conversion. */
export function usdForStep(pricing: SioraModelPricing, usage: StepUsage): number {
  const input = Math.max(0, usage.inputTokens)
  const cached = Math.max(0, usage.cacheReadTokens)
  const output = Math.max(0, usage.outputTokens)
  // Cached prompt tokens billed at the discounted rate; the rest at full input
  // rate. Reasoning/cache-write are not reported separately by Workers AI, so
  // output is billed at the flat output rate.
  const inputCost =
    (input - cached) * pricing.input +
    cached * (pricing.cachedInput ?? pricing.input)
  const outputCost = output * pricing.output
  return (inputCost + outputCost) / 1_000_000
}

/** Credit cost of one step's actual usage (the user is charged this). */
export function creditsForStep(pricing: SioraModelPricing, usage: StepUsage): number {
  return usdForStep(pricing, usage) * MARKUP * CREDITS_PER_USD
}

/**
 * The output-token ceiling used by the worst-case reservation: the model's
 * documented max output for a single completion, clamped to the reserve cap so
 * models with very large output budgets don't reserve an absurd amount.
 */
export function reserveOutputCeiling(maxTokens: number): number {
  return Math.min(MAX_RESERVE_OUTPUT_TOKENS, Math.max(1, maxTokens))
}

/**
 * Worst-case credit reservation for a step before it runs.
 *
 * Assumes NO cache (all input at full rate) and caps output at
 * `min(model.maxTokens, MAX_RESERVE_OUTPUT_TOKENS)`, then applies the markup,
 * credit conversion and the refundable safety buffer. The user must have at
 * least this many credits to run the step.
 */
export function reserveForStep(pricing: SioraModelPricing, maxTokens: number, estimatedInputTokens: number): number {
  const input = Math.max(0, estimatedInputTokens)
  const outputCeiling = reserveOutputCeiling(maxTokens)
  const usd = (input * pricing.input + outputCeiling * pricing.output) / 1_000_000
  return usd * MARKUP * CREDITS_PER_USD * SAFETY_BUFFER
}

/**
 * Credit cost of a step's actual usage, given the model. Convenience wrapper
 * for call sites that hold the model (which carries `pricing`).
 */
export function creditsForModelUsage(model: SioraModel, usage: StepUsage): number {
  return creditsForStep(model.pricing, usage)
}

/**
 * The overage to refund after settling a step: the reserved amount minus what
 * was actually used. Never negative (a reserved-but-unused margin, e.g. cache
 * savings or the safety buffer, is returned).
 */
export function refundForStep(reserved: number, actual: number): number {
  return Math.max(0, reserved - actual)
}