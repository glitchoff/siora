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
import { computeNextRunAt, MAX_RUNS_PER_USER_DAY } from '#/lib/schedules/service'
import type { ScheduleTrigger } from '#/lib/schedules/service'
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
  /** First run into this thread (create it + set title); else append + load history. */
  isNew: boolean
}

/**
 * Claim all due schedules and return them for dispatch. Atomic: the `UPDATE …
 * RETURNING *` acquires the rows, so a concurrent sweep claims none of the
 * same rows. Also enforces the per-user daily-run cap by skipping schedules
 * whose user is already at/over the cap.
 */
export async function claimDueSchedules(now = new Date()): Promise<ScheduledRunMessage[]> {
  const db = await getDb()

  const due = await db
    .update(agentSchedules)
    .set({
      lastRunAt: now,
      nextRunAt: sql`${agentSchedules.nextRunAt}`,
    })
    .where(
      and(
        eq(agentSchedules.enabled, true),
        sql`${agentSchedules.nextRunAt} <= ${now}`,
      ),
    )
    .returning()

  const messages: ScheduledRunMessage[] = []
  const runsByUser = new Map<string, number>()

  for (const s of due) {
    const userId = s.userId
    const usedToday = runsByUser.get(userId) ?? (await countRunsToday(userId, now))
    runsByUser.set(userId, usedToday + 1)
    if (usedToday >= MAX_RUNS_PER_USER_DAY) {
      // Over cap — skip this run and leave the schedule enabled; the next
      // tick will recompute next_run_at. Mark it skipped in the ledger.
      await insertRun(s.id, now, 'skipped', 'per-user daily run cap reached')
      continue
    }
    // Recompute the next run time and persist it so this schedule doesn't
    // re-fire every tick within the same hour.
    const trigger: ScheduleTrigger = {
      cadence: s.cadence as 'daily' | 'weekly',
      timeLocal: s.timeLocal,
      weekday: s.weekday ?? undefined,
      timezone: s.timezone,
    }
    const nextRunAt = computeNextRunAt(trigger, now)
    await db
      .update(agentSchedules)
      .set({ nextRunAt, lastRunAt: now })
      .where(eq(agentSchedules.id, s.id))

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
      model: s.model,
      keepHistory,
      isNew,
    })
  }
  return messages
}

/** Insert a ledger row idempotently (unique schedule_id + scheduled_for). */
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
    await db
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
    return true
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