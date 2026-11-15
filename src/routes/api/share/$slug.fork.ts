/**
 * /api/share/$slug/fork — copy a published chat into the caller's threads.
 *
 * Needs a session (a fork has to live in an account) but NOT ownership of the
 * source thread. The client mints `newThreadId` so a retried fork cannot create
 * two threads; `createThread` is already idempotent on the id.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const Route = createFileRoute('/api/share/$slug/fork')({
  server: {
    handlers: {
      POST: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: {
          newThreadId?: string
          title?: string
          uptoMessageId?: string
          promptsOnly?: boolean
          version?: number
        }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const newThreadId = body.newThreadId?.trim()
        if (!newThreadId || !UUID_RE.test(newThreadId)) {
          return Response.json({ error: 'Invalid newThreadId' }, { status: 400 })
        }

        const { forkSharedThread } = await import('#/lib/db/threads.ts')
        const thread = await forkSharedThread({
          userId,
          slug: params.slug ?? '',
          newThreadId,
          version:
            typeof body.version === 'number' && Number.isInteger(body.version) && body.version > 0
              ? body.version
              : undefined,
          title: typeof body.title === 'string' ? body.title.slice(0, 50) : undefined,
          uptoMessageId: typeof body.uptoMessageId === 'string' ? body.uptoMessageId : undefined,
          promptsOnly: body.promptsOnly === true,
        })
        if (!thread) {
          return Response.json({ error: 'Published chat not found' }, { status: 404 })
        }
        return Response.json({ success: true, thread })
      },
    },
  },
})
