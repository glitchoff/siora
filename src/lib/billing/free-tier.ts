/**
 * Free-tier daily request allowance, **per free model**.
 *
 * Signed-in users get `FREE_DAILY_REQUESTS` free requests per day on EACH free
 * model (e.g. deepseek v4 flash AND glm 5.3 flash each have their own 30/day
 * pool). A "request" is one user turn — the entire multi-step generation — and
 * is free in full (no reservation/charge for any of its steps). The counter
 * counts requests per model, not steps.
 *
 * The feature key embeds the model slug (`free_request:<model>`), so the shared
 * `feature_usage` table gives each model its own per-user/per-day pool.
 */
import { eq, gte, and, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { featureUsage } from '#/db/schema.ts'
import { FREE_DAILY_REQUESTS } from './config.ts'

export const FREE_REQUEST_FEATURE = 'free_request'

/** The per-model free-request feature key. */
export function freeRequestFeatureKey(modelId: string): string {
  return `${FREE_REQUEST_FEATURE}:${modelId}`
}

function startOfToday(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

/** How many free requests this user has used on this model today. */
export async function freeRequestsUsedToday(
  userId: string,
  modelId: string,
): Promise<number> {
  const db = await getDb()
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(featureUsage)
    .where(
      and(
        eq(featureUsage.userId, userId),
        eq(featureUsage.feature, freeRequestFeatureKey(modelId)),
        gte(featureUsage.createdAt, startOfToday()),
      ),
    )
  return row?.count ?? 0
}

/** How many free requests remain today for this model. */
export async function freeRequestsRemainingToday(
  userId: string,
  modelId: string,
): Promise<number> {
  const used = await freeRequestsUsedToday(userId, modelId)
  return Math.max(0, FREE_DAILY_REQUESTS - used)
}

/** True when the user still has free requests left on this model today. */
export async function hasFreeRequestsToday(
  userId: string,
  modelId: string,
): Promise<boolean> {
  return (await freeRequestsRemainingToday(userId, modelId)) > 0
}

/**
 * Consumes one free request on this model for today. Should be called once per
 * request that is granted the free allowance. Fails open: a recording hiccup
 * must not break the chat.
 */
export async function consumeFreeRequest(userId: string, modelId: string): Promise<void> {
  try {
    const db = await getDb()
    await db.insert(featureUsage).values({ userId, feature: freeRequestFeatureKey(modelId) })
  } catch (err) {
    console.error('[billing/free] consumeFreeRequest failed:', err)
  }
}