/**
 * GET /api/admin/conversations — recent threads with message counts.
 *
 * GATED server-side before the query module loads, same as the other admin
 * routes. Thread METADATA only; message bodies are never returned.
 *
 * `?userId=` narrows to one user's threads. The filter is applied in SQL rather
 * than on the client because the stream is capped at MAX_ROWS — a client-side
 * filter would only ever search the first page.
 */
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/conversations')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import('../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const { queryConversations, ndjsonStream, CHUNK_SIZE, MAX_ROWS } = await import(
          '../../../lib/admin-queries'
        )
        const userId = new URL(request.url).searchParams.get('userId') ?? undefined
        // Auth already passed above, so once the stream opens the status code is
        // fixed and mid-stream failures travel as an {type:'error'} frame instead.
        return ndjsonStream(
          (offset) => queryConversations(offset, CHUNK_SIZE, userId),
          MAX_ROWS,
        )
      },
    },
  },
})