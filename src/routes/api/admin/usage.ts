/**
 * GET /api/admin/usage — behavioural usage patterns.
 *
 * GATED the same way as every other admin route: `requireAdmin(request.headers)`
 * runs before the query module is imported, so an anonymous request never loads
 * a query.
 *
 * Returns aggregates only. No email, no user id, no message content — this is a
 * "how is the product used" endpoint, not a "who said what" one.
 *
 * `?days=` bounds the time-series parts (hour of day, model mix). Last-activity
 * and thread-depth are all-time by design, so the parameter does not affect them.
 *
 * Relative import specifiers on purpose: dynamic `#/` aliases are not resolved
 * by the Cloudflare worker runtime, only by Vite's client/server transforms.
 */
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/usage')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import(
          '../../../lib/admin-server'
        )
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const { queryUsagePatterns, queryUserUsage } = await import(
          '../../../lib/admin-queries'
        )
        try {
          const raw = new URL(request.url).searchParams.get('days')
          const [usage, users] = await Promise.all([
            queryUsagePatterns(raw ? Number(raw) : 30),
            queryUserUsage(25),
          ])
          return Response.json({ usage, users })
        } catch (err) {
          console.error('[api/admin/usage]', err)
          return Response.json(
            { error: 'Failed to load usage patterns' },
            { status: 500 },
          )
        }
      },
    },
  },
})
