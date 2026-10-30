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
        // Creating a schedule is subscription-only (infra, not model access).
        // PATCH was ungated: a lapsed subscriber could keep a paused schedule
        // and simply re-enable it — the same gate has to cover resumption.
        // Toggling an existing schedule OFF is always allowed, so a user can
        // stop one they no longer pay for.
        if (body.enabled !== false) {
          const { hasSubscription } = await import('#/lib/billing/subscriptions.ts')
          if (!(await hasSubscription(userId))) {
            return Response.json(
              { error: 'Scheduled chats are a Pro feature. Subscribe to resume one.' },
              { status: 403 },
            )
          }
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

      /**
       * POST → run this schedule now, through the exact cron path.
       *
       * Without this the only way to test a schedule is to wait until
       * tomorrow — which is how the TICKET-064 refire loop survived a
       * "verified live" claim. `runScheduleNow` bills and holds identically
       * to a cron run, so there is no second execution path to drift.
       */
      POST: async ({ request, params }: ServerRouteContext) => {
        const { getSession } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        // Same infra gate as creating one: a manual run spends credits and
        // calls a model, so it is not a way around the subscription rule.
        const { hasSubscription } = await import('#/lib/billing/subscriptions.ts')
        if (!(await hasSubscription(userId))) {
          return Response.json(
            { error: 'Scheduled chats are a Pro feature. Subscribe to run one.' },
            { status: 403 },
          )
        }

        // Respect the per-user daily cap — the cap is what makes a flat
        // 1-credit run safe, and a "run now" button must not bypass it.
        const { countRunsToday, MAX_RUNS_PER_USER_DAY } = await import('#/lib/schedules/service')
        if ((await countRunsToday(userId)) >= MAX_RUNS_PER_USER_DAY) {
          return Response.json(
            { error: `Daily limit reached (${MAX_RUNS_PER_USER_DAY} runs). Try again tomorrow.` },
            { status: 429 },
          )
        }

        const { runScheduleNow } = await import('#/lib/schedules/run')
        try {
          const status = await runScheduleNow(userId, params.scheduleId ?? '')
          return Response.json({ status })
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : 'Run failed' },
            { status: 400 },
          )
        }
      },

      DELETE: async ({ request, params }: ServerRouteContext) => {
        const { getSession } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { deleteSchedule } = await import('#/lib/schedules/service')
        const res = await deleteSchedule(userId, params.scheduleId ?? '')
        return res.ok
          ? Response.json({ ok: true })
          : Response.json({ error: res.error }, { status: 400 })
      },
    },
  },
})