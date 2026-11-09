import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'

/**
 * /api/agents/$agentId/schedules — one agent's schedules, owned by the caller.
 *
 * GET  → { schedules, runs, cap, usedToday, timezone }
 * POST → create a schedule (dashboard surface; no in-chat approval gate)
 *
 * NOTE (spa: true): server-only deps (schedule service → drizzle/pg) are
 * imported dynamically inside the handlers, never statically at module scope,
 * so none of it leaks into the client bundle. Matches `/api/agents.ts`.
 */
export const Route = createFileRoute('/api/agents/$agentId/schedules/')({
  server: {
    handlers: {
      GET: async ({ request, params }: ServerRouteContext) => {
        const { getSession } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getModeConfig } = await import('#/lib/modes/catalog')
        if (!getModeConfig(params.agentId ?? '')) {
          return Response.json({ error: 'Unknown agent' }, { status: 404 })
        }

        const {
          listSchedules,
          listRuns,
          countRunsToday,
          MAX_RUNS_PER_USER_DAY,
          MAX_SCHEDULES_PER_USER,
        } = await import('#/lib/schedules/service')
        const [schedules, runs, usedToday] = await Promise.all([
          listSchedules(userId),
          listRuns(userId, { agentId: params.agentId ?? '', limit: 25 }),
          countRunsToday(userId),
        ])
        return Response.json({
          schedules: schedules.filter((s) => s.agentId === params.agentId),
          runs,
          cap: MAX_RUNS_PER_USER_DAY,
          scheduleCap: MAX_SCHEDULES_PER_USER,
          // Across *all* agents — the cap is per user, not per agent.
          enabledSchedules: schedules.filter((s) => s.enabled).length,
          usedToday,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        })
      },

      POST: async ({ request, params }: ServerRouteContext) => {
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
        }
        try {
          body = await request.json()
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        if (!body.trigger || !body.action) {
          return Response.json({ error: 'trigger and action are required' }, { status: 400 })
        }

        // Scheduled runs are infrastructure: they wake up and call a model on
        // your behalf while nobody is watching. Subscription only, so a credit
        // balance cannot buy unattended compute. Existing schedules are left
        // alone; this gates creation only.
        const { hasSubscription } = await import('#/lib/billing/subscriptions.ts')
        if (!(await hasSubscription(userId))) {
          return Response.json(
            { error: 'Scheduled chats are a Pro feature. Subscribe to create one.' },
            { status: 403 },
          )
        }

        const { createSchedule } = await import('#/lib/schedules/service')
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