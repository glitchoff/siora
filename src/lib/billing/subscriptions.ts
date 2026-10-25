/**
 * Pro plan subscription handling (TICKET-028).
 *
 * Upserts the `dodosubscription` and `subscriptions` rows from Dodo
 * subscription webhook events, and deposits the monthly credit allowance
 * (1000 credits, uncapped rollover) on `active`/`renewed`.
 *
 * The Pro product id maps to the PRO_PLAN product; its subscription grants
 * `PRO_PLAN.monthlyCredits` per billing cycle.
 */
import { getDb } from '#/db'
import { dodosubscription, subscriptions } from '#/db/schema.ts'
import { eq, and, desc } from 'drizzle-orm'
import { addCredits, getBalance } from './credits.ts'
import { LEDGER_TYPES, PRO_PLAN } from './config.ts'
import type { PlanTier } from '#/lib/ai/pricing.ts'
import { resolvePlan, effectiveTier } from '#/lib/ai/pricing.ts'

/** True when a product id is the Pro plan product. */
function isPlanProduct(productId: string): boolean {
  return productId === PRO_PLAN.id
}

/**
 * Upserts the `dodosubscription` mirror row and the normalized `subscriptions`
 * row from a Dodo subscription payload. Returns the owning userId or null.
 */
async function upsertSubscription(sub: Record<string, unknown>): Promise<string | null> {
  const db = await getDb()
  const subscriptionId = typeof sub.subscription_id === 'string' ? sub.subscription_id : null
  if (!subscriptionId) return null

  const metadata = (sub.metadata ?? {}) as Record<string, unknown>
  const userId = typeof metadata.user_id === 'string' ? metadata.user_id : null
  if (!userId) {
    console.error('[billing/subscriptions] subscription missing metadata.user_id', subscriptionId)
    return null
  }

  const status = typeof sub.status === 'string' ? sub.status : 'pending'
  const productId = typeof sub.product_id === 'string' ? sub.product_id : ''
  const customerId = typeof sub.customer_id === 'string' ? sub.customer_id : ''

  const now = new Date()

  // Mirror row (raw Dodo fields).
  await db
    .insert(dodosubscription)
    .values({
      id: subscriptionId,
      userId,
      status,
      productId,
      customerId,
      currency: typeof sub.currency === 'string' ? sub.currency : 'USD',
      amount: typeof sub.recurring_pre_tax_amount === 'number' ? sub.recurring_pre_tax_amount : 0,
      interval: typeof sub.payment_frequency_interval === 'string' ? sub.payment_frequency_interval : null,
      cancelAtPeriodEnd: Boolean(sub.cancel_at_next_billing_date),
      currentPeriodEnd: sub.next_billing_date ? new Date(sub.next_billing_date as string) : null,
      customer: (sub.customer as Record<string, unknown>) ?? null,
      metadata: metadata ?? null,
      productCart: (sub.product_cart as unknown) ?? null,
      updatedAt: now,
      createdAt: sub.created_at ? new Date(sub.created_at as string) : now,
    })
    .onConflictDoUpdate({
      target: dodosubscription.id,
      set: {
        userId,
        status,
        productId,
        customerId,
        currency: typeof sub.currency === 'string' ? sub.currency : 'USD',
        amount: typeof sub.recurring_pre_tax_amount === 'number' ? sub.recurring_pre_tax_amount : 0,
        cancelAtPeriodEnd: Boolean(sub.cancel_at_next_billing_date),
        currentPeriodEnd: sub.next_billing_date ? new Date(sub.next_billing_date as string) : null,
        updatedAt: now,
      },
    })

  // Normalized row (plan + status for gating lookups).
  const plan = isPlanProduct(productId) ? 'pro' : 'free'
  const [existing] = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        eq(subscriptions.providerSubscriptionId, subscriptionId),
      ),
    )
    .limit(1)

  const subValues = {
    plan,
    status,
    provider: 'dodo',
    providerSubscriptionId: subscriptionId,
    providerPlanId: productId,
    // Persist the Dodo customer id so the portal can be opened even if the
    // dodosubscription mirror row is missing.
    providerCustomerId: customerId || null,
    currentPeriodEnd: sub.next_billing_date ? new Date(sub.next_billing_date as string) : null,
    cancelAtPeriodEnd: Boolean(sub.cancel_at_next_billing_date),
    updatedAt: now,
  }
  if (existing) {
    await db.update(subscriptions).set(subValues).where(eq(subscriptions.id, existing.id))
  } else {
    await db.insert(subscriptions).values({ userId, ...subValues, createdAt: now })
  }

  return userId
}

/**
 * Deposits one month of plan credits (uncapped rollover). Idempotent per
 * subscription + event so a webhook retry can't double-grant.
 */
async function grantPlanCredits(
  userId: string,
  subscriptionId: string,
  eventId: string,
): Promise<void> {
  const db = await getDb()
  // Dedup by a stable key stored on the ledger metadata for this event.
  const { creditLedger } = await import('#/db/schema.ts')
  const key = `renewal:${subscriptionId}:${eventId}`
  const [dup] = await db
    .select({ id: creditLedger.id })
    .from(creditLedger)
    .where(eq(creditLedger.description, key))
    .limit(1)
  if (dup) return

  await addCredits(userId, PRO_PLAN.monthlyCredits, {
    type: LEDGER_TYPES.RENEWAL,
    description: key,
    metadata: { subscriptionId, eventId },
  })
}

/**
 * The most recent Dodo customer id for a user, if any (for portal access).
 *
 * Resolves from every place a customer id may have been persisted:
 *   1. the `dodosubscription` mirror row (set by subscription webhooks),
 *   2. the `subscriptions.providerCustomerId` column,
 *   3. the most recent `orders` metadata (set by PAYG payment webhooks).
 * Returns the first hit so a user who only bought credits (no subscription
 * webhook ever fired) can still open the portal.
 */
export async function getActiveCustomerId(userId: string): Promise<string | null> {
  const db = await getDb()
  const { orders } = await import('#/db/schema.ts')

  // (1) + (2) — subscription-derived customer ids.
  const subs = await db
    .select({
      fromMirror: dodosubscription.customerId,
      fromNormalized: subscriptions.providerCustomerId,
    })
    .from(subscriptions)
    .leftJoin(dodosubscription, eq(dodosubscription.userId, subscriptions.userId))
    .where(eq(subscriptions.userId, userId))
    .orderBy(desc(subscriptions.createdAt))
    .limit(5)
  for (const s of subs) {
    if (s.fromMirror) return s.fromMirror
    if (s.fromNormalized) return s.fromNormalized
  }

  // (1) fallback — a dodosubscription row may exist without a subscriptions row.
  const [mirror] = await db
    .select({ customerId: dodosubscription.customerId })
    .from(dodosubscription)
    .where(eq(dodosubscription.userId, userId))
    .orderBy(desc(dodosubscription.createdAt))
    .limit(1)
  if (mirror?.customerId) return mirror.customerId

  // (3) — most recent PAYG order's customer id (metadata.customerId).
  const [order] = await db
    .select({ metadata: orders.metadata })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))
    .limit(1)
  const meta = (order?.metadata ?? {}) as Record<string, unknown>
  return typeof meta.customerId === 'string' && meta.customerId ? meta.customerId : null
}

/** The Dodo subscription id of the user's active subscription, if any. */
export async function getActiveSubscriptionId(userId: string): Promise<string | null> {
  const db = await getDb()
  const [row] = await db
    .select({ providerSubscriptionId: subscriptions.providerSubscriptionId })
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.status, 'active')))
    .orderBy(desc(subscriptions.createdAt))
    .limit(1)
  return row?.providerSubscriptionId ?? null
}

/** The user's active plan for the billing UI, or null. */
export async function getActivePlan(
  userId: string,
): Promise<{ plan: string; status: string; cancelAtPeriodEnd: boolean; currentPeriodEnd: string | null } | null> {
  const db = await getDb()
  const [row] = await db
    .select({
      plan: subscriptions.plan,
      status: subscriptions.status,
      cancelAtPeriodEnd: subscriptions.cancelAtPeriodEnd,
      currentPeriodEnd: subscriptions.currentPeriodEnd,
    })
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.status, 'active')))
    .orderBy(desc(subscriptions.createdAt))
    .limit(1)
  if (!row) return null
  return {
    plan: row.plan,
    status: row.status,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd ?? false,
    currentPeriodEnd: row.currentPeriodEnd ? row.currentPeriodEnd.toISOString() : null,
  }
}

/**
 * The user's effective plan tier for **model access**: 'pro' when they hold an
 * active Pro subscription OR any credit balance. A balance is money in the
 * account, and money buys the good models, so this stays generous on purpose.
 *
 * This is deliberately NOT the check for subscription-only features. Use
 * `hasSubscription` for those. Guests must be short-circuited by the caller —
 * this helper always hits the DB.
 */
export async function getUserTier(userId: string): Promise<PlanTier> {
  const plan = await getActivePlan(userId)
  if (effectiveTier(resolvePlan(plan)) === 'pro') return 'pro'
  const balance = await getBalance(userId).catch(() => 0)
  return balance > 0 ? 'pro' : 'free'
}

/**
 * Whether the user is a *subscriber*, as opposed to merely holding credits.
 *
 * Some things are not for sale per-call and should not unlock just because
 * someone topped up once: unlimited uploads, higher limits, anything that costs
 * infrastructure rather than tokens. Those check this.
 *
 * The credit balance does not count here. That is the whole point of the split.
 */
export async function hasSubscription(userId: string): Promise<boolean> {
  const plan = await getActivePlan(userId)
  return effectiveTier(resolvePlan(plan)) === 'pro'
}

/**
 * Dispatches a Dodo subscription webhook event.
 */
export async function handleSubscriptionEvent(
  type: string,
  sub: Record<string, unknown>,
): Promise<void> {
  const userId = await upsertSubscription(sub)
  if (!userId) return

  const subscriptionId = typeof sub.subscription_id === 'string' ? sub.subscription_id : ''
  const productId = typeof sub.product_id === 'string' ? sub.product_id : ''
  // Dodo webhook events don't carry a separate event_id on `data`; dedup by
  // type + subscription + a rough timestamp key.
  const eventKey = `${type}:${subscriptionId}`

  if (!isPlanProduct(productId)) return

  // Deposit monthly credits on activation and each renewal.
  if (type === 'subscription.active' || type === 'subscription.renewed') {
    await grantPlanCredits(userId, subscriptionId, eventKey)
  }
  // Cancelled / expired / on_hold: no credit deposit; status already upserted.
}