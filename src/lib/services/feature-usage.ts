/**
 * Feature usage tracking — per-user, per-day.
 *
 * Records every time a user exercises a feature (web_search, retrieve,
 * file_upload, …) into the `feature_usage` table and reports today's counts.
 * Pure tracking: no quotas, no plan/billing resolution. Recording is
 * best-effort and never throws — a usage hiccup must not break a feature.
 *
 * Ported from siora-chat `lib/services/feature-limiter.ts` (tracking half only).
 */
import { featureUsage } from '#/db/schema'
import { eq, and, gte, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { createLogger } from '#/lib/logger'

const log = createLogger('feature-usage', 'record')

function startOfToday(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

/**
 * Fire-and-forget record of one feature use for a user. Fails open: a DB error
 * logs and is swallowed so the underlying feature keeps working.
 */
export async function recordFeatureUse(userId: string, feature: string): Promise<void> {
  try {
    const db = await getDb()
    await db.insert(featureUsage).values({ userId, feature })
  } catch (err) {
    log.error(`Failed to record ${feature} use:`, err)
  }
}

/**
 * Today's usage counts grouped by feature for a user. Single GROUP BY query,
 * so it is O(1) regardless of how many features exist.
 */
export async function getFeatureUsageToday(userId: string): Promise<Record<string, number>> {
  const db = await getDb()
  const rows = await db
    .select({
      feature: featureUsage.feature,
      count: sql<number>`count(*)::int`,
    })
    .from(featureUsage)
    .where(and(eq(featureUsage.userId, userId), gte(featureUsage.createdAt, startOfToday())))
    .groupBy(featureUsage.feature)

  return Object.fromEntries(rows.map((r) => [r.feature, r.count]))
}

/** Today's count for a single feature. */
export async function getSingleFeatureUsageToday(userId: string, feature: string): Promise<number> {
  const db = await getDb()
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(featureUsage)
    .where(
      and(
        eq(featureUsage.userId, userId),
        eq(featureUsage.feature, feature),
        gte(featureUsage.createdAt, startOfToday()),
      ),
    )
  return rows[0]?.count ?? 0
}