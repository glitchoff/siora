/**
 * User-agent persistence — the enabled agent set (≤5) + last-used tracking.
 *
 * The catalogue is static (SSG-friendly); this is the per-user layer on top.
 * Every function is scoped by `userId`.
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { userAgents as userAgentsTable } from '#/db/schema.ts'

/** Hard cap on enabled agents per user. */
export const MAX_ENABLED_AGENTS = 5

export interface UserAgentRow {
  id: string
  modeId: string
  enabled: boolean
  lastUsedAt: Date | null
}

/** All rows for a user (enabled or not), newest last-used first. */
export async function listUserAgents(userId: string): Promise<UserAgentRow[]> {
  const db = await getDb()
  const rows = await db
    .select({
      id: userAgentsTable.id,
      modeId: userAgentsTable.modeId,
      enabled: userAgentsTable.enabled,
      lastUsedAt: userAgentsTable.lastUsedAt,
    })
    .from(userAgentsTable)
    .where(eq(userAgentsTable.userId, userId))
    .orderBy(desc(userAgentsTable.lastUsedAt), asc(userAgentsTable.createdAt))
  return rows
}

/** The enabled mode ids (≤5) for a user. */
export async function listEnabledAgentIds(userId: string): Promise<string[]> {
  const db = await getDb()
  const rows = await db
    .select({ modeId: userAgentsTable.modeId })
    .from(userAgentsTable)
    .where(and(eq(userAgentsTable.userId, userId), eq(userAgentsTable.enabled, true)))
    .orderBy(desc(userAgentsTable.lastUsedAt))
  return rows.map(r => r.modeId)
}

/** Recently-used agent ids (any state), for the "recent" row. */
export async function listRecentAgentIds(userId: string, limit = 8): Promise<string[]> {
  const db = await getDb()
  const rows = await db
    .select({ modeId: userAgentsTable.modeId })
    .from(userAgentsTable)
    .where(and(eq(userAgentsTable.userId, userId), sql`${userAgentsTable.lastUsedAt} is not null`))
    .orderBy(desc(userAgentsTable.lastUsedAt))
    .limit(limit)
  return rows.map(r => r.modeId)
}

/** The number of enabled agents for a user. */
export async function countEnabledAgents(userId: string): Promise<number> {
  const db = await getDb()
  const rows = await db
    .select({ count: sql<number>`count(*)` })
    .from(userAgentsTable)
    .where(and(eq(userAgentsTable.userId, userId), eq(userAgentsTable.enabled, true)))
  return Number(rows[0]?.count ?? 0)
}

/**
 * Enable a mode for a user. Returns `{ ok: false, reason: 'cap' }` when the
 * 5-agent cap would be exceeded. Idempotent for a mode already enabled.
 */
export async function enableAgent(userId: string, modeId: string): Promise<
  | { ok: true; enabled: string[]; cap: number }
  | { ok: false; reason: 'cap' | 'unknown'; enabled: string[]; cap: number }
> {
  const db = await getDb()
  const existing = await db
    .select({ id: userAgentsTable.id, enabled: userAgentsTable.enabled })
    .from(userAgentsTable)
    .where(and(eq(userAgentsTable.userId, userId), eq(userAgentsTable.modeId, modeId)))

  if (existing.length > 0 && existing[0].enabled) {
    const enabled = await listEnabledAgentIds(userId)
    return { ok: true, enabled, cap: MAX_ENABLED_AGENTS }
  }

  const count = await countEnabledAgents(userId)
  if (count >= MAX_ENABLED_AGENTS) {
    const enabled = await listEnabledAgentIds(userId)
    return { ok: false, reason: 'cap', enabled, cap: MAX_ENABLED_AGENTS }
  }

  // Upsert the row (create or flip existing to enabled).
  await db
    .insert(userAgentsTable)
    .values({ userId, modeId, enabled: true, lastUsedAt: new Date() })
    .onConflictDoUpdate({
      target: [userAgentsTable.userId, userAgentsTable.modeId],
      set: { enabled: true, lastUsedAt: new Date(), updatedAt: new Date() },
    })

  const enabled = await listEnabledAgentIds(userId)
  return { ok: true, enabled, cap: MAX_ENABLED_AGENTS }
}

/** Disable a mode for a user (does not delete the row / history). */
export async function disableAgent(userId: string, modeId: string): Promise<string[]> {
  const db = await getDb()
  await db
    .update(userAgentsTable)
    .set({ enabled: false, updatedAt: new Date() })
    .where(and(eq(userAgentsTable.userId, userId), eq(userAgentsTable.modeId, modeId)))
  return listEnabledAgentIds(userId)
}

/** Mark a mode as used (touch lastUsedAt). Creates the row if absent. */
export async function touchAgentUsage(userId: string, modeId: string): Promise<void> {
  const db = await getDb()
  await db
    .insert(userAgentsTable)
    .values({ userId, modeId, enabled: false, lastUsedAt: new Date() })
    .onConflictDoUpdate({
      target: [userAgentsTable.userId, userAgentsTable.modeId],
      set: { lastUsedAt: new Date(), updatedAt: new Date() },
    })
}