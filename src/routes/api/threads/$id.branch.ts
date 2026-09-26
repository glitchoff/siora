/**
 * POST /api/threads/$id/branch — clone a conversation up to a message.
 */
import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'
import { branchThread } from '#/lib/db/threads.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const Route = createFileRoute('/api/threads/$id/branch')({
  server: {
    handlers: {
      POST: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { newThreadId?: string; editMessageId?: string; title?: string; editedText?: string }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const newThreadId = body.newThreadId?.trim()
        const editMessageId = body.editMessageId?.trim()
        if (!newThreadId || !editMessageId) {
          return Response.json(
            { error: 'Missing required parameters: newThreadId or editMessageId' },
            { status: 400 },
          )
        }
        if (!UUID_RE.test(newThreadId)) {
          return Response.json({ error: 'Invalid newThreadId format. Expected UUID.' }, { status: 400 })
        }

        const thread = await branchThread({
          userId,
          parentThreadId: params.id ?? '',
          editMessageId,
          newThreadId,
          title: body.title,
          editedText: body.editedText,
        })

        if (!thread) {
          return Response.json(
            { error: 'Failed to branch thread. Verify parent thread exists and contains the message.' },
            { status: 500 },
          )
        }
        return Response.json({ success: true, thread })
      },
    },
  },
})