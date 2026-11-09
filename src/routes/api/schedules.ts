import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'

/**
 * /api/schedules — all of the caller's schedules across every agent.
 *
 * GET → { schedules, runs, cap, usedToday }
 *
 * NOTE (spa: true): server-only deps are imported dynamically inside handlers.
 */
export const Route = createFileRoute('/api/schedules')({
  server: {
    handlers: {
      GET: async ({ request }: ServerRouteContext) => {
        const { getSession } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const {
          listSchedules,
          listRuns,
          countRunsToday,
          MAX_RUNS_PER_USER_DAY,
          MAX_SCHEDULES_PER_USER,
        } = await import('#/lib/schedules/service')
        const [schedules, runs, usedToday] = await Promise.all([
          listSchedules(userId),
          listRuns(userId, { limit: 50 }),
          countRunsToday(userId),
        ])
        return Response.json({
          schedules,
          runs,
          cap: MAX_RUNS_PER_USER_DAY,
          scheduleCap: MAX_SCHEDULES_PER_USER,
          usedToday,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        })
      },
    },
  },
})