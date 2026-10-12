/**
 * Per-request / per-step billing orchestrator for the ChatGeneration DO.
 *
 * A request is either FREE (within the daily allowance — no charge for any of
 * its steps) or BILLED (every step reserves worst-case upfront and settles
 * against the provider's reported usage on step finish).
 *
 * The free decision is made ONCE per request, at start. Free requests consume
 * one unit of the daily allowance and produce no reservation/charge. Billed
 * requests produce one `pre_deduct` reservation per step, an `actual_debit`
 * on step finish, and a `refund` for the unused margin (cache savings +
 * safety buffer).
 *
 * Billing applies to signed-in users only. Guests (anonymous) are never
 * billed here — they are governed by the IP rate-limiter.
 */
import type { SioraModel } from '#/lib/ai/model.ts'
import {
  reserveForStep,
  creditsForStep,
  refundForStep,
  type StepUsage,
} from './cost.ts'
import {
  reserveCredits,
  refundCredits,
  recordActualDebit,
  getBalance,
} from './credits.ts'
import {
  hasFreeRequestsToday,
  consumeFreeRequest,
} from './free-tier.ts'
import { estimateInputTokens, type TokenEstimateMessage } from './estimate.ts'

export interface BillingContext {
  userId: string | null
  threadId: string | null
  model: SioraModel
}

export class RequestBilling {
  private readonly ctx: BillingContext
  private readonly free: boolean
  /** Reserve amounts per step, in the order steps started. Settled FIFO. */
  private reserves: number[] = []
  private totalActual = 0
  private totalRefunds = 0

  private constructor(ctx: BillingContext, free: boolean) {
    this.ctx = ctx
    this.free = free
  }

  /** True when this request runs on the free allowance. */
  get isFree(): boolean {
    return this.free
  }

  /** Total credits actually spent across all billed steps (after refunds). */
  get netSpend(): number {
    return this.totalActual - this.totalRefunds
  }

  /**
   * Resolves whether a signed-in user's request is free today, consuming one
   * free allowance unit when it is. Returns null for guests (never billed).
   */
  static async forRequest(ctx: BillingContext): Promise<RequestBilling | null> {
    if (!ctx.userId) return null // guest — billing not applied
    const isFree = await hasFreeRequestsToday(ctx.userId)
    if (isFree) await consumeFreeRequest(ctx.userId)
    return new RequestBilling(ctx, isFree)
  }

  /**
   * Called on each `onStepStart` (billed requests only). Reserves the
   * worst-case credit cost of the step and returns the reserved amount.
   * Throws when the balance can't cover it (the step must not run).
   */
  async reserveStep(stepMessages: TokenEstimateMessage[]): Promise<number> {
    if (this.free) return 0
    const { model, userId, threadId } = this.ctx
    const estInput = estimateInputTokens(stepMessages)
    const reserve = reserveForStep(model.pricing, model.defaults.maxTokens, estInput)

    const balance = await getBalance(userId!)
    if (balance < reserve) {
      throw new BillingInsufficientError(reserve, balance)
    }

    await reserveCredits(userId!, reserve, {
      threadId,
      modelId: model.value,
      metadata: { reserved: reserve, estInput },
    })
    this.reserves.push(reserve)
    return reserve
  }

  /**
   * Called on each `onStepFinish` (billed requests only). Settles the step
   * against actual provider usage, records the actual debit, and refunds the
   * overage (cache savings + unused safety buffer).
   */
  async settleStep(usage: StepUsage): Promise<void> {
    if (this.free) return
    const { model, userId, threadId } = this.ctx
    const actual = creditsForStep(model.pricing, usage)

    await recordActualDebit(userId!, actual, {
      threadId,
      modelId: model.value,
      metadata: { usage },
    })
    this.totalActual += actual

    const reserved = this.reserves.shift() ?? 0
    if (reserved > actual) {
      const overage = refundForStep(reserved, actual)
      await refundCredits(userId!, overage, {
        threadId,
        modelId: model.value,
        metadata: { overage, reserved, actual },
      })
      this.totalRefunds += overage
    }
  }
}

export class BillingInsufficientError extends Error {
  readonly required: number
  readonly balance: number
  constructor(required: number, balance: number) {
    super(`Insufficient credits: need ${required.toFixed(4)}, have ${balance.toFixed(4)}`)
    this.name = 'BillingInsufficientError'
    this.required = required
    this.balance = balance
  }
}