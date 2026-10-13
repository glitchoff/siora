/**
 * GET /api/admin/stats — platform-wide counters.
 *
 * GATED: `requireAdmin(request.headers)` runs before the DB module is even imported, so an
 * anonymous request never loads a query. Anonymous -> 401, signed-in non-admin
 * -> 403. Neither body reveals whether an email is on the allowlist.
 *
 * The gate lives in `#/lib/admin-server` (server-only). The client-side
 * `isAdminEmail` is NOT used here — it is a forgeable string compare.
 */
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/stats')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import('../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const { queryStats } = await import('../../../lib/admin-queries')
        try {
          return Response.json({ stats: await queryStats() })
        } catch (err) {
          console.error('[api/admin/stats]', err)
          return Response.json({ error: 'Failed to load stats' }, { status: 500 })
        }
      },
    },
  },
})