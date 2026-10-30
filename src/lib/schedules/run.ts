/**
 * Run one scheduled schedule end-to-end. Shared by the queue consumer
 * (`server.ts`) and the admin "Run now" trigger.
 *
 * resolve the action handler → let it fetch/skip/chunk → reserve the flat
 * 1-credit surcharge → dispatch one headless turn per chunk via the
 * ChatGeneration DO → settle (done = charged; failed/skipped = refund + hold).
 * Model usage is billed normally inside each turn.
 */
import type { ScheduledRunMessage } from './scheduler'
import { insertRun, holdSchedule } from './scheduler'
import { resolveAction } from './actions'
import { reserveScheduledFee, refundScheduledFee } from './billing'
import type { ScheduleAction } from './service'

async function getChatGenerationBinding(): Promise<DurableObjectNamespace | null> {
  try {
    const mod = await import(/* @vite-ignore */ 'cloudflare:workers')
    return ((mod.env as unknown as { CHAT_GENERATION: DurableObjectNamespace }).CHAT_GENERATION) ?? null
  } catch {
    return null
  }
}

/** Dispatch one scheduled run to the ChatGeneration DO headless entry. */
async function dispatchRun(m: ScheduledRunMessage): Promise<string> {
  const binding = await getChatGenerationBinding()
  if (!binding) throw new Error('CHAT_GENERATION binding missing')
  const stub = binding.get(binding.idFromName(m.threadId))
  const res = await stub.fetch('https://chat-generate.internal/start-scheduled', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      userId: m.userId,
      threadId: m.threadId,
      agentId: m.agentId,
      action: m.action,
      inputs: m.inputs,
      model: m.model ?? undefined,
      isNew: m.isNew,
    }),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`start-scheduled returned ${res.status}: ${text}`)
  }
  const data = (await res.json().catch(() => ({}))) as { status?: string }
  return data.status ?? 'done'
}

/** Run one scheduled schedule; returns a ledger status for the caller. */
export async function runSchedule(m: ScheduledRunMessage): Promise<'done' | 'failed' | 'skipped'> {
  const action = m.action as ScheduleAction | undefined
  if (!action) {
    await insertRun(m.scheduleId, new Date(m.scheduledFor), 'failed', 'missing action')
    await holdSchedule(m.scheduleId)
    return 'failed'
  }

  const handler = resolveAction(m.agentId, action)
  if (!handler) {
    await insertRun(m.scheduleId, new Date(m.scheduledFor), 'failed', `unsupported action ${action.type}`)
    await holdSchedule(m.scheduleId)
    return 'failed'
  }

  // Handler owns deterministic work (fetch → skip-if-empty → chunk).
  const { skip, skipReason, turns } = await handler({
    userId: m.userId,
    action,
    inputs: m.inputs,
    timezone: m.timezone,
  })
  if (skip) {
    await insertRun(m.scheduleId, new Date(m.scheduledFor), 'skipped', skipReason ?? 'nothing to do')
    return 'skipped' // no surcharge, no model calls
  }

  // Reserve the flat 1-credit surcharge up front (balance −1).
  const reserved = await reserveScheduledFee(m.userId, m.threadId)
  if (!reserved) {
    await insertRun(m.scheduleId, new Date(m.scheduledFor), 'skipped', 'insufficient credits for scheduled fee')
    return 'skipped'
  }

  // Dispatch one headless turn per chunk. Memory-on shares the persistent
  // thread; memory-off isolates chunks in fresh threads. TICKET-053.
  for (const turn of turns) {
    const chunkThreadId = m.keepHistory
      ? m.threadId
      : turns.length > 1
        ? `${m.threadId}-c${turn.chunkIndex}`
        : m.threadId
    const isNew = m.keepHistory ? turn.chunkIndex === 0 && m.isNew : m.isNew
    const outcome = await dispatchRun({
      ...m,
      threadId: chunkThreadId,
      isNew,
      action: { type: 'prompt', prompt: turn.content } as ScheduleAction,
    })
    if (outcome !== 'done') {
      await refundScheduledFee(m.userId, m.threadId)
      await insertRun(m.scheduleId, new Date(m.scheduledFor), 'failed', outcome, chunkThreadId, 0)
      await holdSchedule(m.scheduleId)
      return 'failed'
    }
  }

  await insertRun(m.scheduleId, new Date(m.scheduledFor), 'done', null, m.threadId, 1)
  return 'done'
}

/**
 * Manual "run now": build a ScheduledRunMessage for a single schedule and run
 * it immediately (used by the admin trigger). Returns the ledger status.
 */
export async function runScheduleNow(userId: string, scheduleId: string): Promise<'done' | 'failed' | 'skipped'> {
  const { getSchedule } = await import('./service')
  const s = await getSchedule(userId, scheduleId)
  if (!s) throw new Error('Schedule not found')
  if (!s.enabled) throw new Error('Schedule is disabled')

  const now = new Date()
  const m: ScheduledRunMessage = {
    scheduleId: s.id,
    userId,
    agentId: s.agentId,
    threadId: s.threadId ?? `scheduled-${s.id}-${now.getTime()}`,
    scheduledFor: now.getTime(),
    action: s.action,
    inputs: s.inputs,
    model: s.model,
    keepHistory: s.keepHistory,
    timezone: s.timezone,
    isNew: s.threadId ? !(await threadExists(s.threadId)) : true,
  }
  return runSchedule(m)
}

async function threadExists(threadId: string): Promise<boolean> {
  try {
    const { getDb } = await import('#/db')
    const { threads } = await import('#/db/schema.ts')
    const { eq } = await import('drizzle-orm')
    const db = await getDb()
    const [row] = await db.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).limit(1)
    return !!row
  } catch {
    return false
  }
}