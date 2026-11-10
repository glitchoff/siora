/**
 * Schedule service — the single source of truth for agent schedules.
 *
 * Both front doors call this: the `manage_schedule` agent tool and the
 * dashboard. It owns validation, the connection gate, the daily-run cap,
 * `next_run_at` computation, and idempotent persistence. See
 * `guide/agent-capability-model.md` §3-4 and `plans/scheduled-agents.md`.
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { agentSchedules, scheduledAgentRuns } from '#/db/schema.ts'
import { getModeConfig } from '#/lib/modes/registry'
import { publicModels } from '#/lib/ai/model'
import { modeRequiredConnections, modeScheduleActions } from '#/lib/modes/resolve'
import { resolveAuthHeader } from '#/lib/mcp/oauth.ts'
import { createThread } from '#/lib/db/threads'
import type { ModeActionType } from '#/lib/modes/types'

/** Cap on scheduled runs/day/user across all agents (ask.md A-5 note). */
export const MAX_RUNS_PER_USER_DAY = 10

/**
 * Cap on *enabled* schedules a user may hold across all agents and chats.
 *
 * Bounds the blast radius of an unattended system: every schedule is a timer
 * that spends credits without anyone present, so five is already 5× the daily
 * run cap in potential concurrency. Enforced in `createSchedule` — the single
 * choke point shared by the dashboard routes and the `manage_schedule` tool, so
 * neither front door can bypass it. Paused/cancelled schedules do not count.
 */
export const MAX_SCHEDULES_PER_USER = 5

export type ScheduleCadence = 'daily' | 'weekly'

export interface ScheduleActionPrompt {
  type: 'prompt'
  prompt: string
  /**
   * True for an agent-less schedule created from `/schedules`: it runs in the
   * default mode (Siora) with the user's own sources, and several may exist.
   * Also the marker the partial unique index reads, so it must be persisted.
   */
  generic?: boolean
}
export interface ScheduleActionSpecialized {
  type: ModeActionType
  /** Agent-specific params (e.g. { platform, username } for chess_review). */
  params?: Record<string, unknown>
  /** Optional free-text instruction on top of a deterministic action. */
  prompt?: string
}
export type ScheduleAction = ScheduleActionPrompt | ScheduleActionSpecialized

/**
 * True for an agent-less scheduled prompt. A type guard rather than an inline
 * `action.generic` check: `generic` only exists on the prompt variant, so the
 * union does not narrow on it.
 */
export function isGenericPromptAction(
  action: ScheduleAction | null | undefined,
): action is ScheduleActionPrompt & { generic: true } {
  return action?.type === 'prompt' && (action as ScheduleActionPrompt).generic === true
}

export interface ScheduleTrigger {
  cadence: ScheduleCadence
  /** User's local time of day, 'HH:MM'. */
  timeLocal: string
  /** 0-6 for weekly cadence. */
  weekday?: number
  /** IANA timezone. */
  timezone: string
  /**
   * ISO-3166 alpha-2 country for the schedule's context. Omitted means "not
   * set" — handlers fall back to their own default.
   */
  country?: string
}

export interface ScheduleInput {
  userId: string
  agentId: string
  trigger: ScheduleTrigger
  action: ScheduleAction
  /** User-selected model (ask.md A-6). */
  model?: string
  /** Non-secret setup inputs collected at setup. */
  inputs?: Record<string, unknown>
  /** MCP catalogId when the agent requires a connection. */
  connectionId?: string
  /** Memory on/off (TICKET-053): true reuses one persistent thread per run. */
  keepHistory?: boolean
  /** Delivery channel ids (TICKET-082). */
  delivery?: string[]
}

export interface ScheduleRow {
  id: string
  userId: string
  agentId: string
  cadence: ScheduleCadence
  timeLocal: string
  weekday: number | null
  timezone: string
  country: string | null
  inputs: Record<string, unknown> | null
  action: ScheduleAction | null
  connectionId: string | null
  model: string | null
  keepHistory: boolean
  threadId: string | null
  enabled: boolean
  /** Delivery channel ids for a completed run (TICKET-082). */
  delivery: string[] | null
  nextRunAt: Date
  lastRunAt: Date | null
  lastStatus: string | null
  createdAt: Date
  updatedAt: Date
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

/** Format a validated time-local into the next UTC instant at-or-after now. */
export function computeNextRunAt(trigger: ScheduleTrigger, from = new Date()): Date {
  const [h, m] = trigger.timeLocal.split(':').map((n) => Number(n) || 0)
  // Resolve the next wall-clock occurrence in the user's IANA zone, DST-safe.
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: trigger.timezone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  // Start search 24h back so a same-instant schedule (created just before its
  // time today) still resolves to today if not yet passed.
  for (let offsetHours = -24; offsetHours <= 24; offsetHours++) {
    const candidate = new Date(from.getTime() + offsetHours * 3_600_000)
    const parts = fmt.formatToParts(candidate)
    const ho = Number(parts.find((p) => p.type === 'hour')?.value)
    const mi = Number(parts.find((p) => p.type === 'minute')?.value)
    if (trigger.cadence === 'daily' && ho === h && mi === m) {
      return candidate
    }
    if (trigger.cadence === 'weekly') {
      const dow = candidate.getUTCDay()
      if (dow === (trigger.weekday ?? 0) && ho === h && mi === m) {
        return candidate
      }
    }
  }
  // Fallback: next day at the requested time (approximate).
  const next = new Date(from)
  next.setUTCDate(next.getUTCDate() + 1)
  next.setUTCHours(h, m, 0, 0)
  return next
}

/**
 * Validate a schedule action against the agent's declared capabilities.
 * `prompt` is always supported; specialized types must be declared.
 */
export function validateAction(agentId: string, action: ScheduleAction): string | null {
  const mode = getModeConfig(agentId)
  if (!mode) return `Unknown agent: ${agentId}`
  if (action.type !== 'prompt' && !modeScheduleActions(agentId).includes(action.type)) {
    return `Agent ${agentId} does not support action type '${action.type}'`
  }
  return null
}

/**
 * Validate the model a schedule runs with. A slug that no longer exists (or is
 * internal) would make every run fail at dispatch, so reject it at save time.
 * Empty means "use the agent's own model" — resolved at run time.
 */
export function validateModel(model: string | undefined): string | null {
  if (!model) return null
  const found = publicModels.find((m) => m.value === model)
  if (!found) return `Unknown or unavailable model: ${model}`
  return null
}

/**
 * The model a stored schedule should actually run with.
 *
 * A schedule holds a model id chosen at creation time and runs unattended, so a
 * model that is later removed from the catalog (e.g. the 2026-11-20 Workers AI
 * deprecation, TICKET-081) would otherwise fail every run with nobody watching.
 * Fall back to the default and let the caller surface that the model changed.
 */
export function resolveScheduleModel(model: string | null | undefined): {
  model: string | undefined
  retired: boolean
} {
  if (!model) return { model: undefined, retired: false }
  if (publicModels.some((m) => m.value === model)) return { model, retired: false }
  return { model: undefined, retired: true }
}

/** Human-readable label for an action, used in the persistent thread title. */export function actionLabel(action: ScheduleAction): string {
  if (action.type === 'prompt') return 'Prompt'
  // e.g. chess_review → 'Chess review'; unknown → the raw type.
  return action.type.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Title for a schedule's persistent thread, e.g. "Chess Teacher · Daily review". */
export function threadTitleFor(agentId: string, action: ScheduleAction): string {
  // A generic schedule still runs as its agent (Siora) — the thread title keeps
  // the agent prefix so the thread is identifiable, with the prompt after it.
  if (isGenericPromptAction(action)) {
    const firstLine = action.prompt.trim().split('\n')[0] ?? ''
    const mode = getModeConfig(agentId)
    const agent = mode?.name ?? agentId
    if (firstLine) {
      const short = firstLine.length > 50 ? `${firstLine.slice(0, 47)}…` : firstLine
      return `${agent} · ${short}`
    }
  }
  const mode = getModeConfig(agentId)
  return `${mode?.name ?? agentId} · ${actionLabel(action)}`
}

/**
 * Ensure a persistent thread exists for a memory-enabled schedule and return
 * its id. Idempotent via createThread's onConflict-do-nothing, so a rename by
 * the user is never clobbered. The id is derived from the schedule's eventual
 * id is not known pre-insert, so the caller passes a fresh uuid.
 */
async function buildPersistentThread(
  userId: string,
  threadId: string,
  agentId: string,
  action: ScheduleAction,
): Promise<void> {
  await createThread(userId, {
    id: threadId,
    title: threadTitleFor(agentId, action),
    metadata: { kind: 'scheduled', agentId, actionType: action.type },
  })
}

/**
 * Connection gate: an agent that requires a connection must have a healthy one.
 * Uses the existing request-agnostic OAuth refresh (resolveAuthHeader).
 */
async function connectionHealthy(userId: string, connectionId: string): Promise<boolean> {
  const header = await resolveAuthHeader(userId, connectionId)
  return header !== null
}

/** List a user's schedules, newest first. */
export async function listSchedules(userId: string): Promise<ScheduleRow[]> {
  const db = await getDb()
  const rows = await db
    .select()
    .from(agentSchedules)
    .where(eq(agentSchedules.userId, userId))
    .orderBy(asc(agentSchedules.nextRunAt))
  return rows as ScheduleRow[]
}

/** Get one schedule by id, scoped to the user. */
export async function getSchedule(userId: string, id: string): Promise<ScheduleRow | null> {
  const db = await getDb()
  const [row] = await db
    .select()
    .from(agentSchedules)
    .where(and(eq(agentSchedules.id, id), eq(agentSchedules.userId, userId)))
    .limit(1)
  return (row as ScheduleRow | undefined) ?? null
}

/**
 * Create a schedule. Validates the action + connection gate, enforces the
 * one-per-(user,agent) rule and the daily-run cap, then inserts.
 */
export async function createSchedule(input: ScheduleInput): Promise<Result<ScheduleRow>> {
  const isGeneric = isGenericPromptAction(input.action)

  // A generic schedule has no agent behind it: it runs in the default mode
  // with the user's own sources. Everything agent-specific (the persona, the
  // connection gate, the one-per-agent rule) is skipped for it.
  const mode = getModeConfig(input.agentId)
  if (!mode && !isGeneric) return { ok: false, error: `Unknown agent: ${input.agentId}` }
  if (isGeneric && !input.action.prompt?.trim()) {
    return { ok: false, error: 'A scheduled prompt is required' }
  }

  const err = isGeneric ? null : validateAction(input.agentId, input.action)
  if (err) return { ok: false, error: err }
  const modelErr = validateModel(input.model)
  if (modelErr) return { ok: false, error: modelErr }

  const required = isGeneric ? [] : modeRequiredConnections(input.agentId)
  if (required.length > 0) {
    if (!input.connectionId) return { ok: false, error: `Agent ${input.agentId} requires a connection` }
    if (!(await connectionHealthy(input.userId, input.connectionId))) {
      return { ok: false, error: `Connection '${input.connectionId}' is not connected` }
    }
  }

  const db = await getDb()

  // Per-user schedule cap. Counts enabled rows only, so pausing one frees a
  // slot — the limit is on live timers, not on history. Checked before the
  // one-per-agent rule so the message names the real constraint.
  const [{ active }] = await db
    .select({ active: sql<number>`count(*)::int` })
    .from(agentSchedules)
    .where(and(eq(agentSchedules.userId, input.userId), eq(agentSchedules.enabled, true)))
  if (active >= MAX_SCHEDULES_PER_USER) {
    return {
      ok: false,
      error: `You already have ${MAX_SCHEDULES_PER_USER} active schedules — the limit. Pause or delete one before adding another.`,
    }
  }

  if (!isGeneric) {
    const existing = await db
      .select({ id: agentSchedules.id })
      .from(agentSchedules)
      .where(and(eq(agentSchedules.userId, input.userId), eq(agentSchedules.agentId, input.agentId)))
      .limit(1)
    if (existing.length > 0) {
      return { ok: false, error: `Agent ${input.agentId} already has a schedule` }
    }
  }

  const nextRunAt = computeNextRunAt(input.trigger)
  // Memory on: mint a persistent thread now and reuse it on every run. Its id
  // is generated here (the schedule id is DB-defaulted after insert).
  const keepHistory = input.keepHistory === true
  const threadId = keepHistory ? crypto.randomUUID() : null
  if (keepHistory && threadId) {
    await buildPersistentThread(input.userId, threadId, input.agentId, input.action)
  }
  const [inserted] = await db
    .insert(agentSchedules)
    .values({
      userId: input.userId,
      agentId: input.agentId,
      cadence: input.trigger.cadence,
      timeLocal: input.trigger.timeLocal,
      weekday: input.trigger.weekday ?? null,
      timezone: input.trigger.timezone,
      country: input.trigger.country ?? null,
      inputs: input.inputs ? JSON.parse(JSON.stringify(input.inputs)) : null,
      action: JSON.parse(JSON.stringify(input.action)),
      connectionId: input.connectionId ?? null,
      model: input.model ?? null,
      keepHistory,
      threadId,
      delivery: input.delivery ?? [],
      enabled: true,
      nextRunAt,
    })
    .returning()
  return { ok: true, value: inserted as ScheduleRow }
}

/** Update a schedule's trigger/action/model/enabled (connection gate rechecked). */
export async function updateSchedule(
  userId: string,
  id: string,
  patch: Partial<ScheduleInput> & { enabled?: boolean },
): Promise<Result<ScheduleRow>> {
  const db = await getDb()
  const existing = await getSchedule(userId, id)
  if (!existing) return { ok: false, error: 'Schedule not found' }

  if (patch.action) {
    const generic = isGenericPromptAction(patch.action)
    const err = generic ? null : validateAction(existing.agentId, patch.action)
    if (err) return { ok: false, error: err }
  }
  if (patch.model !== undefined) {
    const modelErr = validateModel(patch.model)
    if (modelErr) return { ok: false, error: modelErr }
  }
  const required = modeRequiredConnections(existing.agentId)
  if (required.length > 0) {
    const connectionId = patch.connectionId ?? existing.connectionId
    if (!connectionId || !(await connectionHealthy(userId, connectionId))) {
      return { ok: false, error: `Connection '${connectionId}' is not connected` }
    }
  }

  const trigger = patch.trigger
  // Same slack as the sweep: editing the trigger must not resolve back to the
  // instant that just ran (see `rescheduleAll` in scheduler.ts).
  const nextRunAt = trigger
    ? computeNextRunAt(trigger, new Date(Date.now() + 5 * 60_000))
    : existing.nextRunAt

  // Memory flip: turning ON mints a persistent thread; turning OFF drops it
  // (the thread row stays for history, but runs no longer reuse it).
  const wantsKeep = patch.keepHistory === true
  let keepHistory = existing.keepHistory
  let threadId = existing.threadId
  if (patch.keepHistory !== undefined && patch.keepHistory !== existing.keepHistory) {
    keepHistory = wantsKeep
    if (wantsKeep) {
      threadId = existing.threadId ?? crypto.randomUUID()
      await buildPersistentThread(
        userId,
        threadId,
        existing.agentId,
        patch.action ?? (existing.action as ScheduleAction),
      )
    } else {
      threadId = null
    }
  }

  const [updated] = await db
    .update(agentSchedules)
    .set({
      cadence: trigger?.cadence ?? existing.cadence,
      timeLocal: trigger?.timeLocal ?? existing.timeLocal,
      weekday: trigger?.weekday ?? existing.weekday,
      timezone: trigger?.timezone ?? existing.timezone,
      country: trigger?.country ?? existing.country,
      action: patch.action ? JSON.parse(JSON.stringify(patch.action)) : existing.action,
      inputs: patch.inputs ? JSON.parse(JSON.stringify(patch.inputs)) : existing.inputs,
      connectionId: patch.connectionId ?? existing.connectionId,
      model: patch.model ?? existing.model,
      keepHistory,
      threadId,
      delivery: patch.delivery ?? existing.delivery ?? [],
      enabled: patch.enabled ?? existing.enabled,
      nextRunAt,
      updatedAt: new Date(),
    })
    .where(and(eq(agentSchedules.id, id), eq(agentSchedules.userId, userId)))
    .returning()
  return { ok: true, value: updated as ScheduleRow }
}

/** Cancel (disable) a schedule. Soft — keeps history. */
export async function cancelSchedule(userId: string, id: string): Promise<Result<ScheduleRow>> {
  return updateSchedule(userId, id, { enabled: false })
}

/** Hard-delete a schedule (row + cascaded run ledger). No confirmation of state. */
export async function deleteSchedule(userId: string, id: string): Promise<Result<boolean>> {
  const db = await getDb()
  const rows = await db
    .delete(agentSchedules)
    .where(and(eq(agentSchedules.id, id), eq(agentSchedules.userId, userId)))
    .returning()
  return rows.length > 0
    ? { ok: true, value: true }
    : { ok: false, error: 'Schedule not found' }
}

/** Number of runs a user has scheduled for today (UTC) — for the daily cap. */
export async function countRunsToday(userId: string, now = new Date()): Promise<number> {
  const db = await getDb()
  const start = new Date(now)
  start.setUTCHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setUTCDate(start.getUTCDate() + 1)
  const rows = await db
    .select({ count: sql<number>`count(*)` })
    .from(scheduledAgentRuns)
    .innerJoin(agentSchedules, eq(scheduledAgentRuns.scheduleId, agentSchedules.id))
    .where(
      and(
        eq(agentSchedules.userId, userId),
        sql`${scheduledAgentRuns.scheduledFor} >= ${start}`,
        sql`${scheduledAgentRuns.scheduledFor} < ${end}`,
      ),
    )
  return Number(rows[0]?.count ?? 0)
}

/** A ledger row shaped for the UI (schedule + run together). */
export interface ScheduleRunRow {
  id: string
  scheduleId: string
  agentId: string
  scheduledFor: Date
  status: string
  threadId: string | null
  creditsSpent: string | null
  error: string | null
  createdAt: Date
}

/** Recent runs for a user's schedules, newest first (for the run history UI). */
export async function listRuns(
  userId: string,
  opts: { agentId?: string; limit?: number } = {},
): Promise<ScheduleRunRow[]> {
  const db = await getDb()
  const limit = Math.max(1, Math.min(50, opts.limit ?? 20))
  const rows = await db
    .select({
      id: scheduledAgentRuns.id,
      scheduleId: scheduledAgentRuns.scheduleId,
      agentId: agentSchedules.agentId,
      scheduledFor: scheduledAgentRuns.scheduledFor,
      status: scheduledAgentRuns.status,
      threadId: scheduledAgentRuns.threadId,
      creditsSpent: scheduledAgentRuns.creditsSpent,
      error: scheduledAgentRuns.error,
      createdAt: scheduledAgentRuns.createdAt,
    })
    .from(scheduledAgentRuns)
    .innerJoin(agentSchedules, eq(scheduledAgentRuns.scheduleId, agentSchedules.id))
    .where(
      and(
        eq(agentSchedules.userId, userId),
        opts.agentId ? eq(agentSchedules.agentId, opts.agentId) : undefined,
      ),
    )
    .orderBy(desc(scheduledAgentRuns.scheduledFor))
    .limit(limit)
  return rows as ScheduleRunRow[]
}