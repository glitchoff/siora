import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'
import { getDb } from '#/db/index.ts'
import { threads, messages } from '#/db/schema.ts'
import { asc, eq } from 'drizzle-orm'

/**
 * GET /api/threads/$id/load — thread metadata + full history for rehydration.
 * Session-cookie scoped: unauthenticated → 401, foreign/missing thread → 404.
 */
export const Route = createFileRoute('/api/threads/$id/load')({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const { id } = params
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) {
          console.log('[threads/load] 401 no session', { id })
          return Response.json({ error: 'Sign in required' }, { status: 401 })
        }

        const db = await getDb()

        const [threadRow, messageRows] = await Promise.all([
          db.select().from(threads).where(eq(threads.id, id)).limit(1),
          db.select().from(messages).where(eq(messages.threadId, id)).orderBy(asc(messages.createdAt)),
        ])

        if (threadRow.length === 0 || threadRow[0].userId !== userId) {
          console.log('[threads/load] 404', { id, found: threadRow.length > 0 })
          return Response.json({ error: 'Chat not found' }, { status: 404 })
        }
        console.log('[threads/load] ok', {
          id,
          title: threadRow[0].title,
          messageCount: messageRows.length,
        })

        const thread = threadRow[0]
        const msgs = messageRows.map((m) => ({
          id: m.msgid,
          role: m.role,
          parts: m.parts,
          ...(m.metadata ? { metadata: m.metadata } : {}),
        }))

        return Response.json({
          messages: msgs,
          title: thread.title,
          metadata: thread.metadata,
        })
      },
    },
  },
})
