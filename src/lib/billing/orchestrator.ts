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
import { canAccess, type PlanTier } from '#/lib/ai/pricing.ts'
import {
  reserveForStep,
  creditsForStep,
  type StepUsage,
} from './cost.ts'
import {
  reserveCredits,
  refundCredits,
  recordActualDebit,
  getBalance,
  addCredits,
} from './credits.ts'
import { LEDGER_TYPES } from './config.ts'
import {
  hasFreeRequestsToday,
  consumeFreeRequest,
} from './free-tier.ts'
import { estimateInputTokens, type TokenEstimateMessage } from './estimate.ts'

export interface BillingContext {
  userId: string | null
  threadId: string | null
  model: SioraModel
  /** Caller's plan tier. Free users only get the free allowance on free models. */
  planTier?: PlanTier
}

export class RequestBilling {
  private readonly ctx: BillingContext
  private readonly free: boolean
  /**
   * Reserve amounts per step, in the order steps started. Settled FIFO — but
   * each entry remembers WHICH model it was reserved for, because a council
   * turn runs several models at once and a reservation must be settled and
   * refunded against the price it was taken at, not the request's default.
   */
  private reserves: { credits: number; model: SioraModel }[] = []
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

  /**
   * Total credits actually spent across all billed steps (after refunds).
   *
   * Clamped at zero: a refund can return the reserve but cannot hand back more
   * than was taken for this request. Without the clamp a step that reported no
   * usage produced `0 - reserved`, and the usage panel showed a *negative*
   * charge as if the reply had earned credits.
   */
  get netSpend(): number {
    return Math.max(0, this.totalActual - this.totalRefunds)
  }

  /**
   * Resolves whether a signed-in user's request is free today, consuming one
   * free allowance unit when it is. Returns null for guests (never billed).
   *
   * The free allowance is per-model and only applies to FREE-tier models. A
   * paid user (or anyone running a Pro model) is always billed per-step, so
   * Pro models can never be consumed for free.
   */
  static async forRequest(ctx: BillingContext): Promise<RequestBilling | null> {
    if (!ctx.userId) return null // guest — billing not applied
    const planTier = ctx.planTier ?? 'free'
    const eligible = planTier === 'free' && canAccess(ctx.model.tier, 'free')
    const isFree = eligible && (await hasFreeRequestsToday(ctx.userId, ctx.model.value))
    if (isFree) await consumeFreeRequest(ctx.userId, ctx.model.value)
    return new RequestBilling(ctx, isFree)
  }

  /**
   * Called on each `onStepStart` (billed requests only). Reserves the
   * worst-case credit cost of the step and returns the reserved amount.
   * Throws when the balance can't cover it (the step must not run).
   *
   * `model` defaults to the request's model. Pass it explicitly when a turn
   * runs more than one model (a council) — the reserve is priced at that
   * model's rates and settled at the same ones.
   */
  async reserveStep(
    stepMessages: TokenEstimateMessage[],
    model: SioraModel = this.ctx.model,
  ): Promise<number> {
    if (this.free) return 0
    const { userId, threadId } = this.ctx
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
    this.reserves.push({ credits: reserve, model })
    return reserve
  }

  /**
   * Called on each `onStepFinish` (billed requests only). Settles the step
   * against actual provider usage, records the actual debit, and refunds the
   * overage (cache savings + unused safety buffer).
   *
   * `model` must be the same model whose `reserveStep` this settles. When it is
   * omitted the oldest outstanding reservation is used — correct for the
   * single-model path, where steps always finish in the order they started.
   */
  async settleStep(usage: StepUsage, model?: SioraModel): Promise<void> {
    if (this.free) return
    const { userId, threadId } = this.ctx
    const entry = this.takeReserve(model)
    const settledModel = entry?.model ?? model ?? this.ctx.model
    const actual = creditsForStep(settledModel.pricing, usage)

    // Informational audit row recording the TRUE provider cost of this step.
    await recordActualDebit(userId!, actual, {
      threadId,
      modelId: settledModel.value,
      metadata: { usage },
    })
    this.totalActual += actual

    const reserved = entry?.credits ?? 0
    // Single settlement delta (ancient siora settleCredits semantics): apply
    // `reserved - actual` to the balance. Positive → refund overage; negative
    // → debit the excess (actual exceeded reserve, e.g. a model out-runs the
    // reserve output cap). Either way net balance lands on -actual.
    const diff = reserved - actual
    if (diff > 0) {
      await refundCredits(userId!, diff, {
        threadId,
        modelId: settledModel.value,
        metadata: { overage: diff, reserved, actual },
      })
      this.totalRefunds += diff
    } else if (diff < 0) {
      await addCredits(userId!, diff, {
        type: LEDGER_TYPES.SETTLE_CORRECTION,
        description: `Debited ${(-diff).toFixed(4)} credits (actual exceeded reserve)`,
        threadId,
        modelId: settledModel.value,
        metadata: { excess: -diff, reserved, actual },
      })
    }
  }

  /**
   * Pops the reservation to settle. With an explicit `model`, the OLDEST
   * outstanding reservation for that model — required for a council, where
   * several models reserve concurrently and finish in any order. Without one,
   * the oldest reservation overall, which is the single-model FIFO path.
   */
  private takeReserve(model?: SioraModel): { credits: number; model: SioraModel } | undefined {
    if (!model) return this.reserves.shift()
    const index = this.reserves.findIndex((r) => r.model.value === model.value)
    if (index === -1) return undefined
    return this.reserves.splice(index, 1)[0]
  }

  /**
   * Returns every outstanding (started-but-never-finished) reservation. Called
   * on any exit path where `onStepFinish` may not have fired for an in-flight
   * step — abort, provider error, stream error, insufficient credits on a
   * later step. Without this, a step that reserved but never produced usage
   * strands its credits on the user's balance.
   *
   * Refunds are grouped per model so each ledger row names the model it was
   * reserved against — a council can strand reserves from several at once.
   */
  async settleAll(): Promise<void> {
    if (this.free) return
    const { userId, threadId } = this.ctx
    const strandedByModel = new Map<string, { credits: number; model: SioraModel }>()
    while (this.reserves.length > 0) {
      const entry = this.reserves.shift()!
      const prev = strandedByModel.get(entry.model.value)
      if (prev) prev.credits += entry.credits
      else strandedByModel.set(entry.model.value, { ...entry })
    }
    for (const { credits, model } of strandedByModel.values()) {
      if (credits <= 0) continue
      await refundCredits(userId!, credits, {
        threadId,
        modelId: model.value,
        metadata: { stranded: credits, reason: 'aborted-step', reserved: credits, actual: 0 },
      })
      this.totalRefunds += credits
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