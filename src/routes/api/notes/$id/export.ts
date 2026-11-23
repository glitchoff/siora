import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'

/**
 * Export a note. `?format=md|html` is handled here; Word and PDF are produced
 * client-side from the same block tree (TICKET-119).
 */
export const Route = createFileRoute('/api/notes/$id/export')({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })

        const url = new URL(request.url)
        const format = url.searchParams.get('format') ?? 'md'
        const { getNote } = await import('#/lib/db/notes.ts')
        const note = await getNote(userId, params.id)
        if (!note) return Response.json({ error: 'Not found' }, { status: 404 })

        const { docToMarkdown } = await import('#/lib/notes/blocks.ts')
        const { docToHtml } = await import('#/lib/notes/render.ts')
        const slug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'note'

        if (format === 'html') {
          const html = docToHtml(note.title, note.doc, note.byline)
          return new Response(html, {
            headers: {
              'content-type': 'text/html; charset=utf-8',
              'content-disposition': `inline; filename="${slug}.html"`,
            },
          })
        }

        const md = docToMarkdown(note.title, note.doc)
        return new Response(md, {
          headers: {
            'content-type': 'text/markdown; charset=utf-8',
            'content-disposition': `attachment; filename="${slug}.md"`,
          },
        })
      },
    },
  },
})
