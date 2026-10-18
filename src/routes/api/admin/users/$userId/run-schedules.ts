/**
 * POST /api/admin/users/$userId/run-schedules — run a user's due schedules now.
 *
 * Admin-gated. Claims each of the user's schedules through the same pipeline
 * the cron uses (runSchedule), so a run can be triggered on demand — e.g. to
 * test without waiting for the hourly cron.
 *
 * NOTE (spa: true): server-only deps imported dynamically inside the handler.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'

export const Route = createFileRoute('/api/admin/users/$userId/run-schedules')({
  server: {
    handlers: {
      POST: async ({ request, params }: ServerRouteContext) => {
        const { requireAdmin, adminError } = await import('#/lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const userId = params.userId ?? ''
        if (!userId) return Response.json({ error: 'Missing userId' }, { status: 400 })

        // List the user's schedules and run each that is due/enabled.
        const { listSchedules } = await import('#/lib/schedules/service')
        const { runScheduleNow } = await import('#/lib/schedules/run')
        const schedules = await listSchedules(userId)

        const results: { scheduleId: string; agentId: string; status: string }[] = []
        for (const s of schedules) {
          try {
            const status = await runScheduleNow(userId, s.id)
            results.push({ scheduleId: s.id, agentId: s.agentId, status })
          } catch (e) {
            results.push({
              scheduleId: s.id,
              agentId: s.agentId,
              status: `error: ${e instanceof Error ? e.message : 'unknown'}`,
            })
          }
        }

        return Response.json({ ran: results })
      },
    },
  },
})