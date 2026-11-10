/**
 * Scheduled-run flat surcharge billing (ask.md A-5).
 *
 * The model cost is already billed per-token by the normal chat pipeline. This
 * adds a flat **1-credit** surcharge per scheduled run on top.
 *
 * Semantics (per the human, 2026-10-18):
 *   - reserve 1 credit → the balance is already reduced by 1 (a `pre_deduct`).
 *     That IS the charge; there is no second debit.
 *   - success → nothing more (the 1 credit is already taken).
 *   - fail / skip → refund the 1 credit back (balance +1).
 *
 * So this module only exposes a reserve and a refund — never a "debit".
 */
import { getBalance, refundCredits, reserveCredits } from '#/lib/billing/credits.ts'

/** Flat surcharge per scheduled run. */
export const SCHEDULED_RUN_FEE = 1

/**
 * Reserve the flat surcharge (balance −1). Returns false when the user can't
 * cover it (balance < 1) — the run should be skipped, not run and fail.
 *
 * Deliberately does NOT record a `thread_id`. With `keepHistory: false` the run
 * thread is created lazily inside the DO during dispatch, which happens *after*
 * this reserve — so passing it would violate the `credit_ledger.thread_id`
 * foreign key on every memory-off schedule. The fee belongs to a *run*, and
 * `schedule_runs` already records which one.
 */
export async function reserveScheduledFee(userId: string): Promise<boolean> {
  const balance = await getBalance(userId)
  if (balance < SCHEDULED_RUN_FEE) return false
  await reserveCredits(userId, SCHEDULED_RUN_FEE, {
    metadata: { kind: 'scheduled-run-fee' },
  })
  return true
}

/** Refund the flat surcharge on a failed or skipped run (balance +1). */
export async function refundScheduledFee(userId: string): Promise<void> {
  await refundCredits(userId, SCHEDULED_RUN_FEE, {
    metadata: { kind: 'scheduled-run-fee' },
  })
}