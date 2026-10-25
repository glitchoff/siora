/**
 * Billing configuration.
 *
 * Single home for every tunable in the credit engine. Kept in one module so
 * pricing/markup/limits can't drift between the reservation, settlement and
 * UI code paths.
 */
/** Credits per USD. Kept at a round 100 so $1 buys exactly 100 credits, the
 *  same rate on both paths: a Pro month and a top-up of the same value grant
 *  the same number of credits. */
export const CREDITS_PER_USD = 100
/** Credits granted for a USD amount, at the fixed fiat rate. */
export function creditsForUsd(dollars: number): number {
  return Math.round(dollars * CREDITS_PER_USD)
}
/** Markup over provider model cost applied to every billable call. */
export const MARKUP = 1.07
/**
 * Refundable safety buffer on top of the worst-case per-step reservation.
 * Guards against tokenizer-estimate drift and cache variance. Unused portion
 * is returned to the balance at settlement.
 */
export const SAFETY_BUFFER = 1.1
/**
 * Ceiling on the reserved max output tokens for a single step, regardless of
 * the model's documented `maxTokens`. Keeps models with very large output
 * budgets (e.g. 80K) from reserving an absurd worst-case.
 */
export const MAX_RESERVE_OUTPUT_TOKENS = 32768
/** Free requests per day for signed-in users (each = one user request/turn). */
export const FREE_DAILY_REQUESTS = 30

/** Ledger entry types written by the credit engine. */
export const LEDGER_TYPES = {
  PRE_DEDUCT: 'pre_deduct',
  ACTUAL_DEBIT: 'actual_debit',
  REFUND: 'refund',
  SETTLE_CORRECTION: 'settle_correction',
  PURCHASE: 'purchase',
  RENEWAL: 'renewal',
} as const

/**
 * One-time PAYG credit packs. Each entry is a Dodo product id (env-driven, with
 * a dev/test fallback). Credits are always `dollars × CREDITS_PER_USD`.
 * Product ids come from `DODO_PRODUCT_*` env vars so the live products can be
 * swapped without a code change.
 */

/** Reads an env var, or undefined when process/var is unavailable (workerd). */
function envVar(name: string): string | undefined {
  if (typeof process === 'undefined' || !process.env) return undefined
  return (process.env as Record<string, string | undefined>)[name]
}

/** Minimum arbitrary PAYG purchase (USD). Below this, only fixed packs. */
export const MIN_ARBITRARY_PURCHASE_USD = 5

/**
 * One-time PAYG credit purchase. Single dynamic amount — the user enters any
 * USD amount ≥ MIN_ARBITRARY_PURCHASE_USD at checkout; credits are always
 * `amount × CREDITS_PER_USD`. Maps to one Dodo pay-what-you-want product
 * (env-driven, with a test fallback).
 */
export interface CreditPack {
  /** Stable client-facing key ("custom"). */
  key: string
  id: string
  label: string
}

export const CREDIT_PACKS: CreditPack[] = [
  {
    key: 'custom',
    id: envVar('DODO_PRODUCT_CREDITS_CUSTOM') ?? 'pdt_credits_custom',
    label: 'Buy credits',
  },
]

/**
 * The Pro subscription plan — reuses the existing siora-chat `PRO_MONTHLY`
 * Dodo product (no migration) at $9.99/month. Grants 1000 credits/month,
 * uncapped rollover, auto-renew. Product id env-driven (`DODO_PRODUCT_PRO_MONTHLY`),
 * falling back to the known pro product id.
 */
export const PRO_PLAN = {
  id: envVar('DODO_PRODUCT_PRO_MONTHLY') ?? '***REMOVED***',
  dollars: 9.99,
  monthlyCredits: 1000,
} as const