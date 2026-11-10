/**
 * Scheduled-agent scheduler — the cron sweep + queue dispatch.
 *
 * Hourly cron → `scheduled()` claims due schedules atomically and enqueues one
 * message per due schedule. A queue consumer runs each via the ChatGeneration
 * DO's headless `/start-scheduled` entry, then records the run in the ledger.
 *
 * Idempotency (two layers):
 *   1. Atomic claim — `UPDATE ... WHERE enabled AND next_run_at <= now()
 *      RETURNING *` claims zero of the same rows under concurrency.
 *   2. `unique(schedule_id, scheduled_for)` on `scheduled_agent_runs` makes a
 *      queue redelivery a no-op.
 *
 * See `plans/scheduled-agents.md` and `guide/agent-capability-model.md` §5.
 */
import { and, eq, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { agentSchedules, scheduledAgentRuns, threads as threadsTable } from '#/db/schema.ts'
import { computeNextRunAt, MAX_RUNS_PER_USER_DAY, resolveScheduleModel } from '#/lib/schedules/service'
import { countRunsToday } from '#/lib/schedules/service'

export interface ScheduledRunMessage {
  scheduleId: string
  userId: string
  agentId: string
  threadId: string
  scheduledFor: number
  action: unknown
  inputs: Record<string, unknown> | null
  model: string | null
  /** Memory on/off — true reuses one persistent thread (TICKET-053). */
  keepHistory: boolean
  /** IANA zone of the schedule — handlers must not trust the Worker clock. */
  timezone: string
  /** ISO-3166 alpha-2 from the schedule's context, if set. */
  country?: string | null
  /** First run into this thread (create it + set title); else append + load history. */
  isNew: boolean
  /** Delivery channel ids (TICKET-082). Empty = thread only. */
  delivery?: string[]
}

/**
 * Claim all due schedules and return them for dispatch. Atomic: the `UPDATE …
 * RETURNING *` acquires the rows, so a concurrent sweep claims none of the
 * same rows. Also enforces the per-user daily-run cap by skipping schedules
 * whose user is already at/over the cap.
 */
export async function claimDueSchedules(now = new Date()): Promise<ScheduledRunMessage[]> {
  const db = await getDb()

  // Claim: advance `next_run_at` on the rows we are about to run, and return
  // those rows. Advancing (rather than setting it to `now`) is what stops a
  // second sweep from claiming the same row — the new value is a future
  // instant, so `next_run_at <= now` no longer matches it.
  const due = await db
    .update(agentSchedules)
    .set({ lastRunAt: now, nextRunAt: sql`${agentSchedules.nextRunAt} + interval '1 hour'` })
    .where(
      and(
        eq(agentSchedules.enabled, true),
        sql`${agentSchedules.nextRunAt} <= ${now}`,
      ),
    )
    .returning()

  // Exact rescheduling happens after the run finishes (see `rescheduleAll` in
  // server.ts). The hourly bump above only covers a run that never reports
  // back — a crashed queue message would otherwise re-fire every tick.

  const messages: ScheduledRunMessage[] = []
  const runsByUser = new Map<string, number>()

  for (const s of due) {
    const userId = s.userId
    const usedToday = runsByUser.get(userId) ?? (await countRunsToday(userId, now))
    runsByUser.set(userId, usedToday + 1)
    // Over cap — skip this run, leave the schedule enabled and put it back a
    // day so it doesn't burn a "skipped" ledger row every tick.
    if (usedToday >= MAX_RUNS_PER_USER_DAY) {
      await insertRun(s.id, now, 'skipped', 'per-user daily run cap reached')
      await db
        .update(agentSchedules)
        .set({ nextRunAt: new Date(now.getTime() + 24 * 3_600_000) })
        .where(eq(agentSchedules.id, s.id))
      continue
    }
    // Thread: memory-on schedules reuse their persistent thread_id on every
    // run; memory-off schedules get a fresh per-run thread (no accumulated
    // context). TICKET-053. For memory-on, the first run creates the thread
    // (isNew=true); later runs append and load prior history (isNew=false).
    // lastRunAt was just clobbered by the claim, so we test thread existence.
    const keepHistory = s.keepHistory === true
    const threadId = keepHistory && s.threadId ? s.threadId : `scheduled-${s.id}-${now.getTime()}`
    let isNew = true
    if (keepHistory && s.threadId) {
      const [existingThread] = await db
        .select({ id: threadsTable.id })
        .from(threadsTable)
        .where(eq(threadsTable.id, s.threadId))
        .limit(1)
      isNew = !existingThread
    }

    messages.push({
      scheduleId: s.id,
      userId,
      agentId: s.agentId,
      threadId,
      scheduledFor: now.getTime(),
      action: s.action as unknown,
      inputs: (s.inputs ?? null) as Record<string, unknown> | null,
      // A retired model falls back to the default rather than failing every
      // unattended run (TICKET-081).
      model: resolveScheduleModel(s.model).model ?? null,
      keepHistory,
      timezone: s.timezone,
      isNew,
      delivery: (s.delivery ?? []) as string[],
    })
  }
  return messages
}

/**
 * Recompute `next_run_at` for every enabled schedule from `now`.
 *
 * `computeNextRunAt` is wall-clock anchored: it resolves the user's next
 * local HH:MM. Called right after a run at ~08:00 local, it can resolve to
 * *that same instant* and store it unchanged — the schedule then fires again
 * on the next tick, forever. Every caller must pass a `from` at least a few
 * minutes past the run, so the search window can only reach tomorrow.
 */
const NEXT_RUN_SLACK_MS = 5 * 60_000

/** Reschedule every enabled schedule (the sweep calls this after a run). */
export async function rescheduleAll(now = new Date()): Promise<number> {
  const db = await getDb()
  const rows = await db
    .select({
      id: agentSchedules.id,
      cadence: agentSchedules.cadence,
      timeLocal: agentSchedules.timeLocal,
      weekday: agentSchedules.weekday,
      timezone: agentSchedules.timezone,
    })
    .from(agentSchedules)
    .where(eq(agentSchedules.enabled, true))

  const from = new Date(now.getTime() + NEXT_RUN_SLACK_MS)
  let updated = 0
  for (const row of rows) {
    const nextRunAt = computeNextRunAt(
      {
        cadence: row.cadence as 'daily' | 'weekly',
        timeLocal: row.timeLocal,
        weekday: row.weekday ?? undefined,
        timezone: row.timezone,
      },
      from,
    )
    await db
      .update(agentSchedules)
      .set({ nextRunAt })
      .where(eq(agentSchedules.id, row.id))
    updated++
  }
  return updated
}

/**
 * Insert a ledger row idempotently (unique schedule_id + scheduled_for).
 *
 * Returns **true only when a row was actually written**. The consumer relies
 * on this to detect a Queue redelivery: `onConflictDoNothing` writes zero rows
 * on a duplicate, and a bare `return true` made that check dead code
 * (TICKET-065). `RETURNING` is what makes the distinction observable.
 */
export async function insertRun(
  scheduleId: string,
  scheduledFor: Date,
  status: string,
  error?: string | null,
  threadId?: string | null,
  creditsSpent?: number | null,
): Promise<boolean> {
  const db = await getDb()
  try {
    const rows = await db
      .insert(scheduledAgentRuns)
      .values({
        scheduleId,
        scheduledFor,
        status,
        error: error ?? null,
        threadId: threadId ?? null,
        creditsSpent: creditsSpent != null ? String(creditsSpent) : null,
      })
      .onConflictDoNothing({
        target: [scheduledAgentRuns.scheduleId, scheduledAgentRuns.scheduledFor],
      })
      .returning()
    return rows.length > 0
  } catch {
    return false
  }
}

/**
 * Put a schedule into a held (debarred) state after a failed run: disable it
 * and record `last_status = 'held'` so it stops firing and is visible to the
 * user. Re-enabled by the user via the dashboard/tool (TICKET-046).
 */
export async function holdSchedule(scheduleId: string): Promise<void> {
  const db = await getDb()
  await db
    .update(agentSchedules)
    .set({ enabled: false, lastStatus: 'held', updatedAt: new Date() })
    .where(eq(agentSchedules.id, scheduleId))
}