import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'

/**
 * One note. GET reads, PATCH saves the whole document (the editor's autosave),
 * DELETE removes it. Every handler is user-scoped in the DB layer.
 */
export const Route = createFileRoute('/api/notes/$id')({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })
        const { getNote } = await import('#/lib/db/notes.ts')
        const note = await getNote(userId, params.id)
        if (!note) return Response.json({ error: 'Not found' }, { status: 404 })
        return Response.json({ note })
      },
      PATCH: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })

        let body: { doc?: unknown; title?: string; byline?: string | null } = {}
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON' }, { status: 400 })
        }

        const { saveNoteDoc } = await import('#/lib/db/notes.ts')
        const ok = await saveNoteDoc(userId, params.id, body.doc ?? [], body.title, body.byline)
        if (!ok) return Response.json({ error: 'Not found' }, { status: 404 })
        return Response.json({ success: true })
      },
      DELETE: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })
        const { deleteNote } = await import('#/lib/db/notes.ts')
        const ok = await deleteNote(userId, params.id)
        if (!ok) return Response.json({ error: 'Not found' }, { status: 404 })
        return Response.json({ success: true })
      },
    },
  },
})
