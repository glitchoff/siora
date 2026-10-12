/**
 * Free-tier daily request allowance.
 *
 * Signed-in users get `FREE_DAILY_REQUESTS` free requests per day. A "request"
 * is one user turn — the entire multi-step generation — and is free in full
 * (no reservation/charge for any of its steps). The counter counts requests,
 * not steps.
 *
 * Reuses the `feature_usage` table with a dedicated feature key (it already
 * has the right per-user/per-day index and read helpers).
 */
import { eq, gte, and, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { featureUsage } from '#/db/schema.ts'
import { FREE_DAILY_REQUESTS } from './config.ts'

export const FREE_REQUEST_FEATURE = 'free_request'

function startOfToday(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

/** How many free requests this user has used today (0..FREE_DAILY_REQUESTS). */
export async function freeRequestsUsedToday(userId: string): Promise<number> {
  const db = await getDb()
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(featureUsage)
    .where(
      and(
        eq(featureUsage.userId, userId),
        eq(featureUsage.feature, FREE_REQUEST_FEATURE),
        gte(featureUsage.createdAt, startOfToday()),
      ),
    )
  return row?.count ?? 0
}

/** How many free requests remain today. */
export async function freeRequestsRemainingToday(userId: string): Promise<number> {
  const used = await freeRequestsUsedToday(userId)
  return Math.max(0, FREE_DAILY_REQUESTS - used)
}

/** True when the user still has free requests left today. */
export async function hasFreeRequestsToday(userId: string): Promise<boolean> {
  return (await freeRequestsRemainingToday(userId)) > 0
}

/**
 * Consumes one free request for today. Should be called once per request that
 * is granted the free allowance. Fails open: a recording hiccup must not break
 * the chat.
 */
export async function consumeFreeRequest(userId: string): Promise<void> {
  try {
    const db = await getDb()
    await db.insert(featureUsage).values({ userId, feature: FREE_REQUEST_FEATURE })
  } catch (err) {
    console.error('[billing/free] consumeFreeRequest failed:', err)
  }
}