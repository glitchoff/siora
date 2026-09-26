/**
 * POST /api/messages/feedback — record a user's report/feedback on a message.
 *
 * No Redis rate limiter here (none in this repo); the length validation is
 * kept from the source. Session-scoped.
 */
import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'
import { createMessageFeedback } from '#/lib/db/messages.ts'

const MIN_LENGTH = 10
const MAX_LENGTH = 2000

export const Route = createFileRoute('/api/messages/feedback')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 })

        let body: { messageId?: string; threadId?: string; type?: string; message?: string }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        if (!body.messageId || typeof body.messageId !== 'string') {
          return Response.json({ error: 'messageId is required' }, { status: 400 })
        }
        if (!body.threadId || typeof body.threadId !== 'string') {
          return Response.json({ error: 'threadId is required' }, { status: 400 })
        }
        if (!body.message || typeof body.message !== 'string') {
          return Response.json({ error: 'message is required' }, { status: 400 })
        }

        const msg = body.message.trim()
        if (msg.length < MIN_LENGTH) {
          return Response.json(
            { error: `Message must be at least ${MIN_LENGTH} characters (${msg.length}/${MIN_LENGTH})` },
            { status: 400 },
          )
        }
        if (msg.length > MAX_LENGTH) {
          return Response.json(
            { error: `Message must be under ${MAX_LENGTH} characters` },
            { status: 400 },
          )
        }

        const type = body.type === 'feedback' ? 'feedback' : 'report'

        try {
          await createMessageFeedback({
            userId,
            threadId: body.threadId,
            messageId: body.messageId,
            type,
            message: msg.slice(0, MAX_LENGTH),
          })
        } catch {
          return Response.json({ error: 'Failed to submit feedback' }, { status: 400 })
        }

        return Response.json({ success: true })
      },
    },
  },
})