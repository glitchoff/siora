/**
 * Credit balance + ledger operations.
 *
 * The live balance lives in `user_credits.balance` and every movement is
 * appended to `credit_ledger` for audit. Balance mutations are atomic
 * `UPDATE … SET balance = balance + n` statements (no read-modify-write), so
 * concurrent reservations can't clobber each other.
 *
 * Note: the Neon HTTP driver (production) does not support `db.transaction`
 * the way node-postgres does — see the MCP batch gotcha — so balance + ledger
 * writes are issued sequentially and must be individually safe to retry.
 */
import { eq, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { userCredits, creditLedger } from '#/db/schema.ts'
import { LEDGER_TYPES } from './config.ts'

export interface LedgerEntryInput {
  userId: string
  /** Positive for credits added, negative for credits removed. */
  amount: number
  type: string
  description?: string
  threadId?: string | null
  modelId?: string | null
  metadata?: Record<string, unknown>
}

/** Ensures a `user_credits` row exists for a user, seeded at 0. */
async function ensureCreditRow(userId: string): Promise<void> {
  const db = await getDb()
  await db
    .insert(userCredits)
    .values({ userId, balance: '0' })
    .onConflictDoNothing({ target: userCredits.userId })
}

/** Current credit balance for a user (never negative by construction). */
export async function getBalance(userId: string): Promise<number> {
  const db = await getDb()
  const [row] = await db
    .select({ balance: userCredits.balance })
    .from(userCredits)
    .where(eq(userCredits.userId, userId))
    .limit(1)
  if (!row) return 0
  return Number(row.balance) || 0
}

/**
 * Atomically adds `delta` (can be negative) to the user's balance and records
 * a ledger entry. The user's balance is never allowed below zero: if the delta
 * would take it negative, it clamps at 0.
 */
export async function addCredits(userId: string, delta: number, entry: Omit<LedgerEntryInput, 'userId' | 'amount'>): Promise<number> {
  if (!Number.isFinite(delta) || delta === 0) return await getBalance(userId)

  const db = await getDb()
  await ensureCreditRow(userId)

  // Clamp: never let the balance go negative. For a reservation (delta < 0)
  // the caller has already verified the balance covers it, so this only
  // triggers on the pathological refund-after-spend path.
  const balanceAfter = delta < 0
    ? await applyClampedDelta(userId, delta)
    : await applyDelta(userId, delta)

  await db.insert(creditLedger).values({
    userId,
    amount: String(delta),
    type: entry.type,
    description: entry.description ?? null,
    threadId: entry.threadId ?? null,
    modelId: entry.modelId ?? null,
    metadata: (entry.metadata as Record<string, unknown>) ?? null,
  })

  return balanceAfter
}

async function applyDelta(userId: string, delta: number): Promise<number> {
  const db = await getDb()
  const [row] = await db
    .update(userCredits)
    .set({ balance: incrementBalance(delta), updatedAt: new Date() })
    .where(eq(userCredits.userId, userId))
    .returning()
  return Number((row as { balance?: unknown } | undefined)?.balance) || 0
}

/** Negative delta clamped at zero balance (GREATEST(0, balance + delta)). */
async function applyClampedDelta(userId: string, delta: number): Promise<number> {
  const db = await getDb()
  const [row] = await db
    .update(userCredits)
    .set({
      balance: sqlClamp(delta),
      updatedAt: new Date(),
    })
    .where(eq(userCredits.userId, userId))
    .returning()
  return Number((row as { balance?: unknown } | undefined)?.balance) || 0
}

/** `balance + n` as a raw SQL expression. */
function incrementBalance(delta: number): ReturnType<typeof sql<number>> {
  return sql`${userCredits.balance} + ${delta}`
}

/** `GREATEST(0, balance + n)` as a raw SQL expression. */
function sqlClamp(delta: number): ReturnType<typeof sql<number>> {
  return sql`GREATEST(0, ${userCredits.balance} + ${delta})`
}

/**
 * Convenience: reserve credits (negative delta) with a `pre_deduct` ledger
 * entry. Returns the new balance. Caller must check `getBalance` >= amount
 * first, or the balance clamps at 0 (which is a failed reservation).
 */
export async function reserveCredits(
  userId: string,
  amount: number,
  input: { threadId?: string | null; modelId?: string | null; metadata?: Record<string, unknown> },
): Promise<number> {
  return addCredits(userId, -amount, {
    type: LEDGER_TYPES.PRE_DEDUCT,
    description: `Reserved ${amount.toFixed(4)} credits for model call`,
    threadId: input.threadId,
    modelId: input.modelId,
    metadata: input.metadata,
  })
}

/**
 * Convenience: refund credits (positive delta) with a `refund` ledger entry.
 */
export async function refundCredits(
  userId: string,
  amount: number,
  input: { threadId?: string | null; modelId?: string | null; metadata?: Record<string, unknown> },
): Promise<number> {
  if (amount <= 0) return await getBalance(userId)
  return addCredits(userId, amount, {
    type: LEDGER_TYPES.REFUND,
    description: `Refunded ${amount.toFixed(4)} credits (reserve overage)`,
    threadId: input.threadId,
    modelId: input.modelId,
    metadata: input.metadata,
  })
}

/**
 * Convenience: final debit after a step settles — the reserved amount is
 * already deducted, so this only records the ACTUAL cost as an `actual_debit`
 * ledger entry (no balance movement; the overage refund is separate).
 */
export async function recordActualDebit(
  userId: string,
  actual: number,
  input: { threadId?: string | null; modelId?: string | null; metadata?: Record<string, unknown> },
): Promise<void> {
  const db = await getDb()
  await db.insert(creditLedger).values({
    userId,
    amount: String(-actual),
    type: LEDGER_TYPES.ACTUAL_DEBIT,
    description: `Actual ${actual.toFixed(4)} credits used`,
    threadId: input.threadId ?? null,
    modelId: input.modelId ?? null,
    metadata: (input.metadata as Record<string, unknown>) ?? null,
  })
}

/** Last 40 ledger entries for a user (for a UI history view). */
export async function listLedger(userId: string, limit = 40): Promise<Array<Record<string, unknown>>> {
  const db = await getDb()
  const rows = await db
    .select()
    .from(creditLedger)
    .where(eq(creditLedger.userId, userId))
    .orderBy(creditLedger.createdAt)
    .limit(limit)
  return rows.map((r) => ({ ...r, amount: Number(r.amount) }))
}