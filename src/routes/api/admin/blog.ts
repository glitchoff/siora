/**
 * GET /api/admin/blog — PostHog blog-traffic analytics for the dashboard.
 *
 * GATED like every other admin route: `requireAdmin(request.headers)` runs
 * before the PostHog module is imported, so no credential is ever touched for a
 * non-admin request.
 *
 * Returns `{ configured: false }` (a 200) when PostHog isn't set up yet, rather
 * than an error. That is the current state — analytics are disabled app-side —
 * and the UI renders an explicit "not connected" note instead of a chart that
 * looks broken.
 */
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/blog')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import(
          '../../../lib/admin-server'
        )
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const { queryBlogViews } = await import('../../../lib/admin-posthog')
        try {
          const raw = new URL(request.url).searchParams.get('days')
          return Response.json({ blog: await queryBlogViews(raw ? Number(raw) : 30) })
        } catch (err) {
          console.error('[api/admin/blog]', err)
          return Response.json(
            { error: 'Failed to load blog analytics' },
            { status: 500 },
          )
        }
      },
    },
  },
})