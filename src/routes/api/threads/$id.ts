/**
 * /api/threads/$id — one thread owned by the current user.
 *
 * Identity comes from the better-auth session cookie. GET returns the thread
 * plus its message history; PATCH renames; DELETE removes (messages cascade).
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/threads/$id')({
  server: {
    handlers: {
      GET: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getThread } = await import('#/lib/db/threads.ts')
        const { listMessages } = await import('#/lib/db/messages.ts')
        const thread = await getThread(userId, params.id ?? '')
        if (!thread) {
          return Response.json({ error: 'Not found' }, { status: 404 })
        }
        const messages = await listMessages(thread.id)
        return Response.json({
          thread,
          messages: messages.map(m => ({ id: m.msgid, role: m.role, parts: m.parts, metadata: m.metadata })),
        })
      },

      PATCH: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { renameThread, setThreadPinned } = await import('#/lib/db/threads.ts')

        let body: { title?: string; pinned?: boolean }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        if (typeof body.pinned === 'boolean') {
          const thread = await setThreadPinned(userId, params.id ?? '', body.pinned)
          if (!thread) {
            return Response.json({ error: 'Not found' }, { status: 404 })
          }
          return Response.json({ success: true, thread })
        }

        if (!body.title?.trim()) {
          return Response.json({ error: 'Title is required' }, { status: 400 })
        }

        const thread = await renameThread(userId, params.id ?? '', body.title)
        if (!thread) {
          return Response.json({ error: 'Not found' }, { status: 404 })
        }
        return Response.json({ success: true, thread })
      },

      DELETE: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { deleteThread } = await import('#/lib/db/threads.ts')
        const deleted = await deleteThread(userId, params.id ?? '')
        if (!deleted) {
          return Response.json({ error: 'Not found' }, { status: 404 })
        }
        return Response.json({ success: true })
      },
    },
  },
})