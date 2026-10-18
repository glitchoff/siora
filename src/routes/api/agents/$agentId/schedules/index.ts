import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth'
import {
  createSchedule,
  listSchedules,
  listRuns,
  countRunsToday,
  MAX_RUNS_PER_USER_DAY,
  type ScheduleAction,
  type ScheduleTrigger,
} from '#/lib/schedules/service'

/**
 * /api/agents/$agentId/schedules — one agent's schedules, owned by the caller.
 *
 * GET  → { schedules, runs, cap, usedToday, timezone }
 * POST → create a schedule (dashboard surface; no in-chat approval gate)
 */
export const Route = createFileRoute('/api/agents/$agentId/schedules/')({
  server: {
    handlers: {
      GET: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getModeConfig } = await import('#/lib/modes/catalog')
        if (!getModeConfig(params.agentId ?? '')) {
          return Response.json({ error: 'Unknown agent' }, { status: 404 })
        }

        const [schedules, runs, usedToday] = await Promise.all([
          listSchedules(userId),
          listRuns(userId, { agentId: params.agentId ?? '', limit: 25 }),
          countRunsToday(userId),
        ])
        return Response.json({
          schedules: schedules.filter((s) => s.agentId === params.agentId),
          runs,
          cap: MAX_RUNS_PER_USER_DAY,
          usedToday,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        })
      },

      POST: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: {
          trigger?: ScheduleTrigger
          action?: ScheduleAction
          model?: string
          inputs?: Record<string, unknown>
          connectionId?: string
          keepHistory?: boolean
        }
        try {
          body = await request.json()
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        if (!body.trigger || !body.action) {
          return Response.json({ error: 'trigger and action are required' }, { status: 400 })
        }
        const res = await createSchedule({
          userId,
          agentId: params.agentId ?? '',
          trigger: body.trigger,
          action: body.action,
          model: body.model,
          inputs: body.inputs,
          connectionId: body.connectionId,
          keepHistory: body.keepHistory,
        })
        return res.ok
          ? Response.json({ schedule: res.value })
          : Response.json({ error: res.error }, { status: 400 })
      },
    },
  },
})