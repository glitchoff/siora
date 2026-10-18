/**
 * `manage_schedule` — a single, self-scoped, GraphQL-style tool so the model
 * can "ask the agent to set its own schedule."
 *
 * One tool, `operation` discriminator: list | get | create | update | cancel.
 * Self-scoped: it only manages schedules for the *current* agent/mode (from
 * context) — never other agents'. Reads run freely; writes (create/update/
 * cancel) are approval-gated via the existing elicitation pattern so the user
 * confirms before a timer starts spending credits.
 *
 * See `guide/agent-capability-model.md` §4 and TICKET-045.
 */
import { tool } from 'ai'
import { z } from 'zod'
import {
  createSchedule,
  getSchedule,
  listSchedules,
  updateSchedule,
  type ScheduleAction,
  type ScheduleTrigger,
} from '#/lib/schedules/service'
import { elicitApproval } from '#/lib/mcp/elicitation.ts'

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
  timeLocal: z.string().describe("User's local time of day, HH:MM."),
  weekday: z.number().min(0).max(6).optional().describe('0-6, required when cadence is weekly.'),
  timezone: z.string().describe('IANA timezone, e.g. America/New_York.'),
})

const contextSchema = z.object({
  userId: z.string().nullable().optional(),
  agentId: z.string().nullable().optional(),
  /** streamId + userId needed for the write approval gate. */
  streamId: z.string().nullable().optional(),
})

type ExecuteOptions = { context?: unknown }

function getContext(ctx: unknown): {
  userId: string
  agentId: string
  streamId: string | null
} {
  const c = (ctx as
    | { userId?: string | null; agentId?: string | null; streamId?: string | null }
    | undefined) ?? {}
  if (!c.userId || !c.agentId) {
    throw new Error('manage_schedule requires an authenticated user and an agent context.')
  }
  return { userId: c.userId, agentId: c.agentId, streamId: c.streamId ?? null }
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

export const manageScheduleTool = tool({
  description:
    "Manage this agent's schedules. One tool, GraphQL-style: pass an `operation` (list, get, create, update, cancel) plus its args. " +
    'Reads (list/get) run immediately. Writes (create/update/cancel) require your confirmation. ' +
    'Self-scoped: only affects the current agent\'s own schedules. A schedule is { trigger, action } where ' +
    'trigger is { cadence: daily|weekly, timeLocal: "HH:MM", weekday?, timezone } and action is { type: "prompt", prompt } ' +
    'or a specialized type (e.g. { type: "chess_review", params }).',
  inputSchema: z.object({
    operation: z.enum(['list', 'get', 'create', 'update', 'cancel']),
    scheduleId: z.string().optional().describe('Needed for get/update/cancel.'),
    trigger: triggerSchema.optional(),
    action: actionSchema.optional(),
    model: z.string().optional().describe('User-selected model for this schedule.'),
    inputs: z.record(z.string(), z.unknown()).optional().describe('Setup inputs (e.g. { username }).'),
    connectionId: z.string().optional(),
    keepHistory: z.boolean().optional().describe('When true, runs reuse one persistent thread (memory across runs). Default false.'),
  }),
  contextSchema,
  execute: async ({ operation, scheduleId, trigger, action, model, inputs, connectionId, keepHistory }, { context }: ExecuteOptions) => {
    const ctx = getContext(context)

    switch (operation) {
      case 'list': {
        const schedules = await listSchedules(ctx.userId)
        return { ok: true, schedules: schedules.map((s) => ({ ...s, inputs: s.inputs })) }
      }

      case 'get': {
        if (!scheduleId) return { ok: false, error: 'scheduleId required' }
        const s = await getSchedule(ctx.userId, scheduleId)
        return s ? { ok: true, schedule: s } : { ok: false, error: 'Schedule not found' }
      }

      case 'create': {
        if (!trigger || !action) return { ok: false, error: 'create requires trigger + action' }
        const summary = `Create a ${trigger.cadence} schedule for this agent at ${trigger.timeLocal} (${trigger.timezone}).`
        if (!(await requireApproval(ctx, summary))) {
          return { ok: false, error: 'Schedule creation not confirmed.' }
        }
        const res = await createSchedule({
          userId: ctx.userId,
          agentId: ctx.agentId,
          trigger: trigger as ScheduleTrigger,
          action: action as ScheduleAction,
          model,
          inputs,
          connectionId,
          keepHistory,
        })
        return res.ok
          ? { ok: true, schedule: res.value }
          : { ok: false, error: res.error }
      }

      case 'update': {
        if (!scheduleId) return { ok: false, error: 'scheduleId required' }
        const summary = `Update schedule ${scheduleId}.`
        if (!(await requireApproval(ctx, summary))) {
          return { ok: false, error: 'Schedule update not confirmed.' }
        }
        const res = await updateSchedule(ctx.userId, scheduleId, {
          trigger: trigger as ScheduleTrigger,
          action: action as ScheduleAction,
          model,
          inputs,
          connectionId,
          keepHistory,
        })
        return res.ok ? { ok: true, schedule: res.value } : { ok: false, error: res.error }
      }

      case 'cancel': {
        if (!scheduleId) return { ok: false, error: 'scheduleId required' }
        if (!(await requireApproval(ctx, `Cancel schedule ${scheduleId}.`))) {
          return { ok: false, error: 'Schedule cancel not confirmed.' }
        }
        const res = await updateSchedule(ctx.userId, scheduleId, { enabled: false })
        return res.ok ? { ok: true, schedule: res.value } : { ok: false, error: res.error }
      }

      default:
        return { ok: false, error: `Unknown operation: ${operation}` }
    }
  },
})