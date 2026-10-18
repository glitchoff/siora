import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth'
import {
  updateSchedule,
  cancelSchedule,
  type ScheduleAction,
  type ScheduleTrigger,
} from '#/lib/schedules/service'

/**
 * /api/agents/$agentId/schedules/$scheduleId — one schedule, owned by the caller.
 *
 * PATCH → update trigger/action/model/inputs/keepHistory/enabled
 * DELETE → cancel (disable) the schedule
 */
export const Route = createFileRoute('/api/agents/$agentId/schedules/$scheduleId')({
  server: {
    handlers: {
      PATCH: async ({ request, params }: ServerRouteContext) => {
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
          enabled?: boolean
        }
        try {
          body = await request.json()
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        const res = await updateSchedule(userId, params.scheduleId ?? '', {
          trigger: body.trigger,
          action: body.action,
          model: body.model,
          inputs: body.inputs,
          connectionId: body.connectionId,
          keepHistory: body.keepHistory,
          enabled: body.enabled,
        })
        return res.ok
          ? Response.json({ schedule: res.value })
          : Response.json({ error: res.error }, { status: 400 })
      },

      DELETE: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const res = await cancelSchedule(userId, params.scheduleId ?? '')
        return res.ok
          ? Response.json({ ok: true })
          : Response.json({ error: res.error }, { status: 400 })
      },
    },
  },
})