/**
 * `manage_schedule` — a single, self-scoped, GraphQL-style tool so the model
 * can create and manage recurring runs from inside a conversation.
 *
 * One tool, `operation` discriminator: list | get | create | update | cancel.
 *
 * **Two scopes**, resolved from context rather than asked of the model:
 *
 * - `agent` — the mode is schedulable (e.g. chess-teacher). The schedule is
 *   bound to that agent, one per agent, with its own action types and the
 *   connection gate.
 * - `chat` — the default Siora mode, which has no agent behind it. Creates a
 *   *generic* scheduled prompt (`action.generic = true`) that runs in the
 *   default mode with the user's own sources. Several may coexist.
 *
 * Reads run freely. Writes are approval-gated via the existing elicitation
 * pattern so the user confirms before a timer starts spending credits.
 *
 * Scheduled **chats** are a Pro feature (the `/api/schedules/create` route
 * enforces `hasSubscription`). The tool enforces the same rule and returns a
 * message a person can act on, not an opaque failure.
 *
 * See `guide/agent-capability-model.md` §4, TICKET-045, TICKET-080.
 */
import { tool } from 'ai'
import { z } from 'zod'
import {
  createSchedule,
  getSchedule,
  isGenericPromptAction,
  listSchedules,
  updateSchedule,
  deleteSchedule,
  type ScheduleAction,
  type ScheduleTrigger,
} from '#/lib/schedules/service'
import { elicitApproval } from '#/lib/mcp/elicitation.ts'
import { DEFAULT_MODE_ID } from '#/lib/modes/catalog'
import { getModelBySlug } from '#/lib/ai/model'

const actionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('prompt'),
    prompt: z.string().describe('The prompt/instruction that defines this scheduled run.'),
  }),
  z.object({
    type: z.string().describe('The specialized action type, e.g. chess_review.'),
    params: z.record(z.string(), z.unknown()).optional(),
    prompt: z.string().optional(),
  }),
])

const triggerSchema = z.object({
  cadence: z.enum(['daily', 'weekly']),
  timeLocal: z.string().describe("User's local time of day, HH:MM (24h)."),
  weekday: z.number().min(0).max(6).optional().describe('0-6, required when cadence is weekly.'),
  timezone: z.string().describe('IANA timezone, e.g. Asia/Kolkata.'),
})

const contextSchema = z.object({
  userId: z.string().nullable().optional(),
  agentId: z.string().nullable().optional(),
  /** streamId + userId needed for the write approval gate. */
  streamId: z.string().nullable().optional(),
  /**
   * True when this mode is schedulable as an agent. Set by the resolver, never
   * by the model — it decides which scope the tool operates in.
   */
  schedulable: z.boolean().nullable().optional(),
})

type ExecuteOptions = { context?: unknown }

interface ToolContext {
  userId: string
  agentId: string
  streamId: string | null
  /** `chat` for the default mode, `agent` for a schedulable agent. */
  scope: 'agent' | 'chat'
  /** Model the creating conversation ran on — inherited by the schedule. */
  modelSlug: string | null
}

function getContext(ctx: unknown): ToolContext {
  const c = (ctx as
    | {
        userId?: string | null
        agentId?: string | null
        streamId?: string | null
        schedulable?: boolean | null
        modelSlug?: string | null
      }
    | undefined) ?? {}
  if (!c.userId || !c.agentId) {
    throw new Error('manage_schedule requires an authenticated user and an agent context.')
  }
  return {
    userId: c.userId,
    agentId: c.agentId,
    streamId: c.streamId ?? null,
    // An agent that is not explicitly schedulable schedules *chats*.
    scope: c.schedulable === true ? 'agent' : 'chat',
    modelSlug: c.modelSlug ?? null,
  }
}

/** Ask the user to confirm a schedule write; returns true on accept. */
async function requireApproval(
  ctx: { userId: string; streamId: string | null },
  summary: string,
): Promise<boolean> {
  if (!ctx.streamId) return false // no browser session — do not write without consent
  const res = await elicitApproval(ctx.streamId, ctx.userId, {
    serverName: 'Siora agents',
    toolName: 'manage_schedule',
    args: { summary },
  })
  return res.action === 'accept'
}

/** Only the current scope's schedules — an agent never edits the user's chats. */
async function scopedList(ctx: ToolContext) {
  const all = await listSchedules(ctx.userId)
  return all.filter((s) =>
    ctx.scope === 'chat'
      ? isGenericPromptAction(s.action)
      : !isGenericPromptAction(s.action) && s.agentId === ctx.agentId,
  )
}

async function scopedGet(ctx: ToolContext, scheduleId: string) {
  const s = await getSchedule(ctx.userId, scheduleId)
  if (!s) return null
  const generic = isGenericPromptAction(s.action)
  if (ctx.scope === 'chat') return generic ? s : null
  return !generic && s.agentId === ctx.agentId ? s : null
}

/** Shape the row into something short enough for the model to read back. */
function view(s: {
  id: string
  cadence: string
  timeLocal: string
  weekday: number | null
  timezone: string
  action: unknown
  model: string | null
  enabled: boolean
  nextRunAt: Date
  lastRunAt: Date | null
  lastStatus: string | null
  keepHistory: boolean
}) {
  return {
    id: s.id,
    trigger: {
      cadence: s.cadence,
      timeLocal: s.timeLocal,
      weekday: s.weekday ?? undefined,
      timezone: s.timezone,
    },
    action: s.action,
    model: s.model,
    enabled: s.enabled,
    nextRunAt: s.nextRunAt,
    lastRunAt: s.lastRunAt,
    lastStatus: s.lastStatus,
    keepHistory: s.keepHistory,
  }
}

const PRO_ERROR =
  'Scheduled chats are a Pro feature. The user needs an active subscription to create one — tell them that, and offer to help them do the task now instead.'

export const manageScheduleTool = tool({
  description:
    'Create and manage recurring scheduled runs. One tool, GraphQL-style: pass an `operation` ' +
    '(list, get, create, update, cancel, delete) plus its args. ' +
    'Reads (list/get) run immediately. Writes (create/update/cancel/delete) require the user\'s confirmation. ' +
    '`cancel` pauses a schedule but keeps it (and its history); `delete` removes it permanently. ' +
    'When the user says "remove" or "get rid of" a schedule, prefer `delete`; use `cancel` for "pause"/"stop for now". ' +
    'In the main Siora chat this creates *scheduled chats* — a prompt that runs on a timer with no user present. ' +
    'A schedule is { trigger, action }: trigger is { cadence: daily|weekly, timeLocal: "HH:MM", weekday?, timezone }, ' +
    'action is { type: "prompt", prompt }. ' +
    'Use this whenever the user asks for something recurring ("every morning", "remind me", "each Friday", ' +
    '"check this daily"). Always pass the user\'s IANA timezone. Prefer a specific, self-contained prompt: ' +
    'nobody will be there to answer a follow-up question at run time.',
  inputSchema: z.object({
    operation: z.enum(['list', 'get', 'create', 'update', 'cancel', 'delete']),
    scheduleId: z.string().optional().describe('Needed for get/update/cancel/delete.'),
    trigger: triggerSchema.optional(),
    action: actionSchema.optional(),
    model: z.string().optional().describe('User-selected model for this schedule.'),
    inputs: z.record(z.string(), z.unknown()).optional().describe('Setup inputs (e.g. { username }).'),
    connectionId: z.string().optional(),
    keepHistory: z
      .boolean()
      .optional()
      .describe('When true, runs reuse one persistent thread (memory across runs). Default false.'),
  }),
  contextSchema,
  execute: async (
    { operation, scheduleId, trigger, action, model, inputs, connectionId, keepHistory },
    { context }: ExecuteOptions,
  ) => {
    const ctx = getContext(context)

    switch (operation) {
      case 'list': {
        const schedules = await scopedList(ctx)
        return { ok: true, scope: ctx.scope, schedules: schedules.map(view) }
      }

      case 'get': {
        if (!scheduleId) return { ok: false, error: 'scheduleId required' }
        const s = await scopedGet(ctx, scheduleId)
        return s ? { ok: true, schedule: view(s) } : { ok: false, error: 'Schedule not found' }
      }

      case 'create': {
        if (!trigger || !action) return { ok: false, error: 'create requires trigger + action' }
        if (action.type === 'prompt' && !action.prompt?.trim()) {
          return { ok: false, error: 'A scheduled prompt is required.' }
        }

        // Scheduled chats are Pro-only, same rule as /api/schedules/create.
        if (ctx.scope === 'chat') {
          const { hasSubscription } = await import('#/lib/billing/subscriptions.ts')
          if (!(await hasSubscription(ctx.userId))) {
            return { ok: false, error: PRO_ERROR }
          }
        }

        // Name the model in the confirmation: the run happens unattended, so
        // this is the user's only chance to notice a costly choice.
        const chosenModel = model ?? ctx.modelSlug ?? undefined
        const modelNote = chosenModel ? ` Model: ${getModelBySlug(chosenModel)?.label ?? chosenModel}.` : ''
        const summary =
          (ctx.scope === 'chat'
            ? `Schedule a chat: "${action.type === 'prompt' ? action.prompt : action.type}" — ` +
              `${trigger.cadence} at ${trigger.timeLocal} (${trigger.timezone}).`
            : `Create a ${trigger.cadence} schedule for this agent at ${trigger.timeLocal} (${trigger.timezone}).`) +
          modelNote
        if (!(await requireApproval(ctx, summary))) {
          return { ok: false, error: 'Schedule creation not confirmed.' }
        }

        const res = await createSchedule({
          userId: ctx.userId,
          // A chat schedule has no agent behind it: it runs in the default mode.
          agentId: ctx.scope === 'chat' ? DEFAULT_MODE_ID : ctx.agentId,
          trigger: trigger as ScheduleTrigger,
          action:
            ctx.scope === 'chat'
              ? ({ type: 'prompt', prompt: (action as { prompt: string }).prompt.trim(), generic: true } as ScheduleAction)
              : (action as ScheduleAction),
          // Inherit the creating conversation's model unless one was passed
          // explicitly — a scheduled chat runs on the model the user was
          // talking to, not the picker's first option.
          model: model ?? ctx.modelSlug ?? undefined,
          inputs,
          connectionId,
          keepHistory,
        })
        return res.ok
          ? { ok: true, scope: ctx.scope, schedule: view(res.value) }
          : { ok: false, error: res.error }
      }

      case 'update': {
        if (!scheduleId) return { ok: false, error: 'scheduleId required' }
        // Scope check before writing — an agent must not edit the user's chats.
        const existing = await scopedGet(ctx, scheduleId)
        if (!existing) return { ok: false, error: 'Schedule not found' }

        const summary = `Update schedule ${scheduleId}.`
        if (!(await requireApproval(ctx, summary))) {
          return { ok: false, error: 'Schedule update not confirmed.' }
        }
        // A chat-scope edit must keep the generic marker, or the partial unique
        // index no longer recognises the row and the run loses its mode.
        let nextAction: ScheduleAction | undefined
        if (action) {
          if (ctx.scope === 'chat' && action.type === 'prompt') {
            const prompt = (action.prompt ?? '').trim()
            if (!prompt) return { ok: false, error: 'A scheduled prompt is required.' }
            nextAction = { type: 'prompt', prompt, generic: true }
          } else {
            nextAction = action as ScheduleAction
          }
        }
        const res = await updateSchedule(ctx.userId, scheduleId, {
          trigger: trigger as ScheduleTrigger,
          action: nextAction,
          model,
          inputs,
          connectionId,
          keepHistory,
        })
        return res.ok ? { ok: true, schedule: view(res.value) } : { ok: false, error: res.error }
      }

      case 'cancel': {
        if (!scheduleId) return { ok: false, error: 'scheduleId required' }
        const existing = await scopedGet(ctx, scheduleId)
        if (!existing) return { ok: false, error: 'Schedule not found' }
        if (!(await requireApproval(ctx, `Pause schedule ${scheduleId}.`))) {
          return { ok: false, error: 'Schedule cancel not confirmed.' }
        }
        const res = await updateSchedule(ctx.userId, scheduleId, { enabled: false })
        return res.ok
          ? { ok: true, schedule: view(res.value), note: 'Paused — the schedule is kept and can be resumed.' }
          : { ok: false, error: res.error }
      }

      case 'delete': {
        if (!scheduleId) return { ok: false, error: 'scheduleId required' }
        const existing = await scopedGet(ctx, scheduleId)
        if (!existing) return { ok: false, error: 'Schedule not found' }
        if (
          !(await requireApproval(
            ctx,
            `Delete schedule ${scheduleId} permanently. Its run history goes with it.`,
          ))
        ) {
          return { ok: false, error: 'Schedule deletion not confirmed.' }
        }
        const res = await deleteSchedule(ctx.userId, scheduleId)
        return res.ok
          ? { ok: true, deleted: scheduleId, note: 'Deleted permanently.' }
          : { ok: false, error: res.error }
      }

      default:
        return { ok: false, error: `Unknown operation: ${operation}` }
    }
  },
})
