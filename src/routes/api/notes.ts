import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/notes')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })
        const { listNotes } = await import('#/lib/db/notes.ts')
        // `threadId` narrows to one conversation — the same boundary the model
        // sees. Omitted, it lists the whole library.
        const threadId = new URL(request.url).searchParams.get('threadId')
        const notes = await listNotes(userId, { threadId })
        return Response.json({ notes })
      },
      POST: async ({ request }: { request: Request }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })

        let body: { title?: string; byline?: string; headings?: string[]; tabTitle?: string } = {}
        try {
          body = (await request.json()) as typeof body
        } catch {
          // empty body is fine — an untitled note
        }
        const { createNote } = await import('#/lib/db/notes.ts')
        const note = await createNote(userId, {
          title: body.title?.trim() || 'Untitled',
          byline: body.byline ?? null,
          headings: body.headings,
          tabTitle: body.tabTitle,
        })
        return Response.json({ note: { id: note.id, title: note.title, url: `/notes/${note.id}` } })
      },
    },
  },
})
