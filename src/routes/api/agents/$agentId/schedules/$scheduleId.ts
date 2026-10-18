import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'

/**
 * /api/agents/$agentId/schedules/$scheduleId — one schedule, owned by the caller.
 *
 * PATCH → update trigger/action/model/inputs/keepHistory/enabled
 * DELETE → cancel (disable) the schedule
 *
 * NOTE (spa: true): server-only deps imported dynamically inside handlers.
 */
export const Route = createFileRoute('/api/agents/$agentId/schedules/$scheduleId')({
  server: {
    handlers: {
      PATCH: async ({ request, params }: ServerRouteContext) => {
        const { getSession } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: {
          trigger?: {
            cadence: 'daily' | 'weekly'
            timeLocal: string
            weekday?: number
            timezone: string
          }
          action?: { type: string; prompt?: string; params?: Record<string, unknown> }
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
        const { updateSchedule } = await import('#/lib/schedules/service')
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
        const { getSession } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { cancelSchedule } = await import('#/lib/schedules/service')
        const res = await cancelSchedule(userId, params.scheduleId ?? '')
        return res.ok
          ? Response.json({ ok: true })
          : Response.json({ error: res.error }, { status: 400 })
      },
    },
  },
})