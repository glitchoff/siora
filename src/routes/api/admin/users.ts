/**
 * GET /api/admin/users — every user, with plan, credits and activity.
 *
 * GATED the same way as /api/admin/stats: session checked server-side before
 * any query module loads. Optional `?search=` narrows by name or email with an
 * indexed ILIKE (see `queryUsers`).
 */
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/users')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import('../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const { queryUsers, ndjsonStream, CHUNK_SIZE, MAX_ROWS } = await import(
          '../../../lib/admin-queries'
        )
        // Auth already passed above, so once the stream opens the status code is
        // fixed and mid-stream failures have to travel as an {type:'error'} frame.
        const search = new URL(request.url).searchParams.get('search') ?? ''
        return ndjsonStream(
          (offset) => queryUsers(search, offset, CHUNK_SIZE),
          MAX_ROWS,
        )
      },
    },
  },
})