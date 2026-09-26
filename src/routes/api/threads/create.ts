import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'
import { createThread } from '#/lib/db/threads.ts'

export const Route = createFileRoute('/api/threads/create')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { id?: string; title?: string; metadata?: Record<string, unknown> }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        const id = body.id?.trim()
        if (!id) {
          return Response.json({ error: 'Missing thread id' }, { status: 400 })
        }

        try {
          const thread = await createThread(userId, {
            id,
            title: body.title ?? 'New Chat',
            metadata: body.metadata ?? null,
          })
          return Response.json({ success: true, thread })
        } catch {
          return Response.json({ error: 'Failed to create thread' }, { status: 500 })
        }
      },
    },
  },
})