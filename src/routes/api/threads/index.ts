import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

/**
 * /api/threads — the current user's thread list, and thread creation.
 *
 * Identity comes from the better-auth session cookie; unauthenticated calls
 * get 401.
 * GET  ?limit=&offset=  → paged list, newest first
 * POST { id, title? }   → create (idempotent on conflict)
 */

export const Route = createFileRoute('/api/threads/')({
  server: {
    handlers: {
      GET: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { listThreads, THREADS_PAGE_SIZE } = await import('#/lib/db/threads.ts')

        const url = new URL(request.url)
        const limit = Number(url.searchParams.get('limit') ?? THREADS_PAGE_SIZE)
        const offset = Number(url.searchParams.get('offset') ?? 0)

        const { threads, hasMore } = await listThreads(userId, {
          limit: Number.isFinite(limit) ? limit : THREADS_PAGE_SIZE,
          offset: Number.isFinite(offset) ? offset : 0,
        })

        return Response.json({ threads, hasMore })
      },

      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { createThread } = await import('#/lib/db/threads.ts')

        let body: { id?: string; title?: string; metadata?: Record<string, unknown> }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const threadId = body.id?.trim() || crypto.randomUUID()

        try {
          const thread = await createThread(userId, {
            id: threadId,
            title: body.title,
            metadata: body.metadata ?? null,
          })
          return Response.json({ success: true, thread })
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : 'Failed to create thread' },
            { status: 500 },
          )
        }
      },
    },
  },
})
