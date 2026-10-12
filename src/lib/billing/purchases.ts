/**
 * One-time credit purchase fulfillment.
 *
 * When a Dodo PAYG payment succeeds, this records an `orders` row and grants
 * the bought credits. Idempotent by `providerPaymentId` so a webhook retry
 * never double-credits.
 */
import { getDb } from '#/db'
import { orders } from '#/db/schema.ts'
import { eq } from 'drizzle-orm'
import { addCredits, getBalance } from './credits.ts'
import { LEDGER_TYPES } from './config.ts'

/** Grants credits for a successful one-time purchase. Idempotent by payment id. */
export async function fulfillCreditPurchase(args: {
  userId: string
  /** Dodo product id that was bought. */
  productId: string
  /** Dodo payment id — the idempotency key. */
  paymentId: string
  /** Credits to grant for this purchase. */
  credits: number
  amount: number
  currency: string
  /** Dodo customer id (from the payment webhook) — persisted for portal access. */
  customerId?: string | null
  metadata?: Record<string, unknown>
}): Promise<number> {
  const db = await getDb()

  // Idempotency: if this payment already credited, return the current balance.
  const [existing] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.providerPaymentId, args.paymentId))
    .limit(1)
  if (existing) return await getBalance(args.userId)

  await db.insert(orders).values({
    userId: args.userId,
    plan: 'credits',
    provider: 'dodo',
    providerPaymentId: args.paymentId,
    providerOrderId: null,
    providerReferenceId: args.paymentId,
    amount: args.amount,
    currency: args.currency,
    status: 'paid',
    metadata: {
      type: 'purchase',
      productId: args.productId,
      credits: args.credits,
      // Keep the Dodo customer id so the portal can be opened later.
      ...(args.customerId ? { customerId: args.customerId } : {}),
      ...(args.metadata ?? {}),
    },
  })

  return addCredits(args.userId, args.credits, {
    type: LEDGER_TYPES.PURCHASE,
    description: `Purchased ${args.credits} credits`,
    metadata: { productId: args.productId, paymentId: args.paymentId },
  })
}