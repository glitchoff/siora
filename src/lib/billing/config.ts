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
/** Markup over provider model cost applied to every billable call. This is a
 *  cost-basis multiplier, not your margin: `SAFETY_BUFFER` is refunded at
 *  settlement, and the money you actually make is the spread between what a
 *  credit costs to produce and what you sell it for (see `CREDIT_PACKS`). */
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

/** Minimum arbitrary PAYG purchase (USD). Kept for the legacy dynamic path. */
export const MIN_ARBITRARY_PURCHASE_USD = 5

/**
 * Selling margin on a credit pack.
 *
 * This is NOT the per-request `MARKUP`, which stays on model cost and is
 * applied inside the credit itself. This is the cut taken when a pack is sold,
 * on top of face value and the payment fee, so topping up is a real sale and
 * not a pass-through at cost.
 */
export const SELL_MARGIN = 0.15

/**
 * Payment fees, carried by the buyer of a pack.
 *
 * A pack sold at exactly face value loses the processor's cut on every sale, so
 * the fee is added on top rather than absorbed. Dodo takes roughly 4% plus 30
 * cents.
 */
export const PAYMENT_FEE_RATE = 0.04
export const PAYMENT_FEE_FIXED_USD = 0.3

/** What `credits` cost to produce, in USD, at the flat 100-to-the-dollar rate. */
export function creditFaceValueUsd(credits: number): number {
  return credits / CREDITS_PER_USD
}

/** USD price of `credits` when sold: face value, the selling margin, and the
 *  payment fee. */
export function creditSellPriceUsd(credits: number): number {
  const face = creditFaceValueUsd(credits)
  const withMargin = face * (1 + SELL_MARGIN)
  return withMargin + withMargin * PAYMENT_FEE_RATE + PAYMENT_FEE_FIXED_USD
}

/**
 * One-time credit top-up.
 *
 * Not a way in. Pro is the only entry point; these packs exist so an existing
 * subscriber can buy more credits when the monthly grant runs out. Fixed
 * amounts only, because a free-form field invites "I typed $3 and got 300
 * credits", which is not a product.
 *
 * All packs reuse the single `pay_what_you_want` Dodo product: the amount is
 * passed in the cart item, so no extra product ids are needed.
 */
export interface CreditPack {
  /** Stable client-facing key. */
  key: string
  /** Dodo product id, shared by every pack. */
  id: string
  label: string
  /** Credits granted. */
  credits: number
  /** USD charged: face value plus the payment fee, rounded up to cents. */
  dollars: number
}

const TOPUP_PRODUCT_ID =
  envVar('DODO_PRODUCT_CREDITS_CUSTOM') ?? 'pdt_credits_custom'

function topupPack(key: string, credits: number, label: string): CreditPack {
  const raw = creditSellPriceUsd(credits)
  return {
    key,
    id: TOPUP_PRODUCT_ID,
    label,
    credits,
    // Round up: never sell below the fee.
    dollars: Math.ceil(raw * 100) / 100,
  }
}

export const CREDIT_PACKS: CreditPack[] = [
  topupPack('topup-1k', 1_000, '1,000 credits'),
  topupPack('topup-5k', 5_000, '5,000 credits'),
  topupPack('topup-20k', 20_000, '20,000 credits'),
]

/** Look a pack up by key, or undefined for anything else. */
export function getCreditPack(key: string): CreditPack | undefined {
  return CREDIT_PACKS.find((p) => p.key === key)
}

/**
 * The Pro subscription plan — reuses the existing siora-chat `PRO_MONTHLY`
 * Dodo product (no migration) at $9.99/month. Uncapped rollover, auto-renew.
 * Product id env-driven (`DODO_PRODUCT_PRO_MONTHLY`), falling back to the known
 * pro product id.
 *
 * The price is fixed at $9.99 and the grant at 750 credits, which at the flat
 * 100-to-the-dollar rate is $7.50 of face value. The rest covers the payment
 * fee and leaves a margin, since there is no infra cost yet.
 */
export const PRO_PRICE_USD = 9.99

/** Credits a Pro month grants. 750 keeps the plan profitable after payment
 *  fees: at $0.0107 of model cost per credit that is $8.03 against a $9.99
 *  price, leaving about $1.27 net. */
export const PRO_MONTHLY_CREDITS = 750

export const PRO_PLAN = {
	id: envVar('DODO_PRODUCT_PRO_MONTHLY') ?? '***REMOVED***',
	dollars: PRO_PRICE_USD,
	monthlyCredits: PRO_MONTHLY_CREDITS,
} as const