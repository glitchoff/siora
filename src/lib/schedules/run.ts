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
import { getModeConfig } from '#/lib/modes/catalog'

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

/**
 * The "when is it?" preamble every scheduled turn carries (TICKET-066).
 *
 * A scheduled run has no user to say "today", and the turn text is only the
 * action + inputs, so the model otherwise has no anchor and will happily use
 * yesterday's information. Resolved in the schedule's own zone — the Worker
 * clock is UTC. Placed at the TOP of the turn: a note after a long PGN block
 * is easy for the model to lose.
 */
export function scheduledDateContext(scheduledFor: Date, timezone?: string): string {
  const fmt = (opts: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat('en-GB', { timeZone: timezone, ...opts }).format(scheduledFor)
    } catch {
      return new Intl.DateTimeFormat('en-GB', opts).format(scheduledFor)
    }
  }
  const date = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const time = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const zone = timezone ?? 'UTC'
  return (
    `Context: this is a scheduled run. The current local date and time is ${date} at ${time} (${zone}). ` +
    'Treat this as "now" — do not assume any other date.\n\n'
  )
}

/**
 * The unattended output shape for a scheduled run (TICKET-067 §3).
 *
 * The interactive persona is a conversation: it asks what the user wants next
 * and stops. Nobody answers a scheduled run, so that closing question is dead
 * weight and the whole message reads as unfinished. This appends a fixed,
 * self-contained shape instead — same persona, different rendering.
 *
 * Returns `''` when the agent declares no `schedule.persona`, so an agent that
 * only supports custom prompts keeps its chat voice.
 */
export function scheduledPersonaSection(agentId: string): string {
  const persona = getModeConfig(agentId)?.capabilities?.schedule?.persona
  if (!persona) return ''

  const sections = persona.sections?.length
    ? `\n\nStructure the reply with these sections, in this order, using these exact headings:\n${persona.sections
        .map((s: string) => `- ${s}`)
        .join('\n')}`
    : ''

  return `## SCHEDULED RUN
This is ${persona.summary}. It runs unattended — nobody is watching, and nobody can answer a question.

- Do NOT ask the user anything, and do not offer to go deeper. There is no follow-up.
- Be self-contained: state everything needed to understand the result without the conversation that would normally surround it.
- Lead with the outcome. If there is nothing worth reporting, say so in one line instead of padding.
- Be concise. This is a digest, not an essay.${sections}`
}

/**
 * A compact "what did we say last time?" block for a run that does NOT keep
 * its history (TICKET-067 §2).
 *
 * With `keepHistory` on, the persistent thread already carries the previous
 * reviews and this is unnecessary. With it off, every run starts cold — so a
 * nightly coach can never say "the same endgame leak recurred", which is most
 * of the value of a recurring agent. Reading the last completed run's
 * conclusion back in is the cheap half of memory.
 *
 * Deliberately a *summary*, not the transcript: a whole previous review is
 * large, and its mid-section detail is not what the next run needs.
 */
export async function previousRunContext(
  scheduleId: string,
  userId: string,
): Promise<string> {
  try {
    const { listRuns } = await import('./service')
    const runs = await listRuns(userId, { limit: 10 })
    const prev = runs.find((r) => r.scheduleId === scheduleId && r.status === 'done' && r.threadId)
    if (!prev?.threadId) return ''

    const { listMessages } = await import('#/lib/db/messages')
    const msgs = await listMessages(prev.threadId)
    const assistant = [...msgs].reverse().find((m) => m.role === 'assistant')
    if (!assistant) return ''

    const text = extractText(assistant).trim()
    if (!text) return ''

    // Head and tail: the conclusion is what a coach builds on, and the tail
    // holds the "one thing to improve" that the next run should check.
    const condensed =
      text.length <= PREV_MAX_CHARS
        ? text
        : `${text.slice(0, PREV_MAX_CHARS / 2).trim()}\n…\n${text.slice(-PREV_MAX_CHARS / 2).trim()}`

    return `## PREVIOUS RUN
Your last completed run for this agent was on ${prev.scheduledFor.toISOString().slice(0, 10)}. Build on it — say what changed, and whether the same issues recurred. Do not simply repeat it.

${condensed}`
  } catch {
    // Memory of a prior run is a nicety; never fail the run for it.
    return ''
  }
}

/** ~1.5k chars ≈ 400 tokens — enough for a conclusion, cheap per run. */
const PREV_MAX_CHARS = 1500

/** Best-effort plain text out of a stored assistant message. */
function extractText(message: { content?: unknown; parts?: unknown }): string {
  const parts = (message as { parts?: { type?: string; text?: string }[] }).parts
  if (Array.isArray(parts)) {
    return parts
      .filter((p) => p?.type === 'text' && typeof p.text === 'string')
      .map((p) => p.text)
      .join('\n')
  }
  const content = message.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((c: { text?: string } | string) => (typeof c === 'string' ? c : (c?.text ?? '')))
      .join('\n')
  }
  return ''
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
    country: m.country,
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

  // With `keepHistory` off every run starts cold, so fold in the conclusion of
  // the last completed run. With it on the persistent thread already carries
  // that context and re-injecting it would duplicate it (TICKET-067 §2).
  const priorContext = m.keepHistory
    ? ''
    : await previousRunContext(m.scheduleId, m.userId)
  const preamble = [scheduledDateContext(new Date(m.scheduledFor), m.timezone), priorContext]
    .filter(Boolean)
    .join('\n\n')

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
      action: {
        type: 'prompt',
        // Every turn carries the run's date, so "today" means today.
        prompt: preamble + turn.content,
      } as ScheduleAction,
    })
    if (outcome !== 'done') {
      await refundScheduledFee(m.userId, m.threadId)
      await insertRun(m.scheduleId, new Date(m.scheduledFor), 'failed', outcome, chunkThreadId, 0)
      await holdSchedule(m.scheduleId)
      return 'failed'
    }
  }

  await insertRun(m.scheduleId, new Date(m.scheduledFor), 'done', null, m.threadId, 1)

  // Delivery (TICKET-082). Best-effort and AFTER the ledger write: the thread is
  // the source of truth, so a dead bot token must not make a successful run
  // look failed. Failures are logged inside `deliver` and reported here only.
  if (m.delivery?.length) {
    try {
      const { deliver } = await import('#/lib/delivery/channels.ts')
      const { getModeConfig } = await import('#/lib/modes/catalog.ts')
      const title = getModeConfig(m.agentId)?.name ?? 'Scheduled run'
      const results = await deliver(m.userId, m.delivery, {
        title,
        body: await runSummary(m.scheduleId, m.threadId),
        url: threadUrl(m.threadId),
      })
      const failed = results.filter(r => !r.ok)
      if (failed.length) {
        console.warn('[schedules] delivery failed:', failed)
      }
    } catch (err) {
      console.error('[schedules] delivery threw:', err)
    }
  }

  return 'done'
}

/**
 * The text a delivered message carries: the agent's final answer for this
 * thread, trimmed. Falls back to a short line when the body cannot be read, so
 * the user still learns the run happened.
 */
async function runSummary(scheduleId: string, threadId: string): Promise<string> {
  try {
    const { getDb } = await import('#/db')
    const { messages } = await import('#/db/schema.ts')
    const { and, desc, eq } = await import('drizzle-orm')
    const db = await getDb()
    const [row] = await db
      .select({ parts: messages.parts })
      .from(messages)
      .where(and(eq(messages.threadId, threadId), eq(messages.role, 'assistant')))
      .orderBy(desc(messages.createdAt))
      .limit(1)
    // Messages store an AI SDK `parts` array, not a plain string.
    const parts = Array.isArray(row?.parts) ? (row.parts as { type?: string; text?: string }[]) : []
    const text = parts
      .filter(p => p?.type === 'text' && typeof p.text === 'string')
      .map(p => p.text as string)
      .join('\n')
      .trim()
    if (text) return text.slice(0, 3500)
  } catch (err) {
    console.error('[schedules] could not read run output:', err)
  }
  return `The run for ${scheduleId} finished. Open Siora to read it.`
}

/** Absolute link back into the app for the delivered message. */
function threadUrl(threadId: string): string | undefined {
  const base = process.env.VITE_PUBLIC_APP_URL
  return base ? `${base.replace(/\/$/, '')}/c/${threadId}` : undefined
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
    country: s.country,
    isNew: s.threadId ? !(await threadExists(s.threadId)) : true,
    delivery: (s.delivery ?? []) as string[],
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