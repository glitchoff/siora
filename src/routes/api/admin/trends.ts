/**
 * GET /api/admin/trends — daily signups, messages and revenue for the charts.
 *
 * GATED the same way as the other admin routes: `requireAdmin(request.headers)`
 * before the query module is imported.
 *
 * Not streamed — this is one small aggregate (≤365 rows), and a JSON response
 * is simpler for the client than reassembling a stream before the first chart
 * can render. The table endpoints stream because they're row-per-user; this one
 * is a fixed-size series.
 *
 * Relative import specifiers on purpose: dynamic `#/` aliases are not resolved
 * by the Cloudflare worker runtime, only by Vite's client/server transforms.
 */
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/trends')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import(
          '../../../lib/admin-server'
        )
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const { queryTrends } = await import('../../../lib/admin-queries')
        try {
          const raw = new URL(request.url).searchParams.get('days')
          const trends = await queryTrends(raw ? Number(raw) : 30)
          return Response.json({ trends })
        } catch (err) {
          console.error('[api/admin/trends]', err)
          return Response.json(
            { error: 'Failed to load trends' },
            { status: 500 },
          )
        }
      },
    },
  },
})