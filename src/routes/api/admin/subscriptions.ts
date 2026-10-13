/**
 * GET /api/admin/subscriptions — every subscription row joined to its owner.
 *
 * GATED server-side before the query module loads, same as the other admin
 * routes. Includes cancelled and expired rows on purpose.
 */
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/subscriptions')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import('../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const { querySubscriptions, ndjsonStream, CHUNK_SIZE, MAX_ROWS } = await import(
          '../../../lib/admin-queries'
        )
        // Auth already passed above, so once the stream opens the status code is
        // fixed and mid-stream failures travel as an {type:'error'} frame instead.
        return ndjsonStream(
          (offset) => querySubscriptions(offset, CHUNK_SIZE),
          MAX_ROWS,
        )
      },
    },
  },
})