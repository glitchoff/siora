import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'

/** Comments on a note — list, add, resolve. */
export const Route = createFileRoute('/api/notes/$id/comments')({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })
        const { listComments } = await import('#/lib/db/notes.ts')
        return Response.json({ comments: await listComments(userId, params.id) })
      },
      POST: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })

        let body: { blockId?: string; anchorText?: string; body?: string } = {}
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON' }, { status: 400 })
        }
        if (!body.body?.trim()) return Response.json({ error: 'Empty comment' }, { status: 400 })

        const { addComment } = await import('#/lib/db/notes.ts')
        const created = await addComment(userId, params.id, {
          blockId: body.blockId ?? null,
          anchorText: body.anchorText ?? null,
          body: body.body,
        })
        if (!created) return Response.json({ error: 'Not found' }, { status: 404 })
        return Response.json({ comment: { id: created.id } })
      },
      PATCH: async ({ request }: { request: Request }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })
        let body: { commentId?: string } = {}
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON' }, { status: 400 })
        }
        if (!body.commentId) return Response.json({ error: 'Missing commentId' }, { status: 400 })
        const { resolveComment } = await import('#/lib/db/notes.ts')
        const ok = await resolveComment(userId, body.commentId)
        return ok ? Response.json({ success: true }) : Response.json({ error: 'Not found' }, { status: 404 })
      },
    },
  },
})
