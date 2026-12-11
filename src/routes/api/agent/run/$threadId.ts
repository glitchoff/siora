/**
 * GET /api/agent/run/:threadId — poll an agent-API run for its result.
 *
 * Auth: `Authorization: Bearer <AGENT_API_KEY>`. Returns the thread's
 * messages as plain [{role, text, files}] — text extracted from parts,
 * files from sandbox_present_files outputs. `complete` is true once an
 * assistant message exists after the last user message.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { verifyAgentRequest, agentUnauthorized, AGENT_USER_ID } from '#/lib/agent-auth.ts'
import { getThread, textOf, filesOf } from '#/lib/db/threads.ts'
import { listMessages } from '#/lib/db/messages.ts'

export const Route = createFileRoute('/api/agent/run/$threadId')({
  server: {
    handlers: {
      GET: async ({ request, params }: ServerRouteContext & { params: { threadId: string } }) => {
        if (!(await verifyAgentRequest(request))) return agentUnauthorized()

        const thread = await getThread(AGENT_USER_ID, params.threadId)
        if (!thread) {
          return Response.json({ error: 'Thread not found for agent account' }, { status: 404 })
        }

        const rows = await listMessages(params.threadId)
        const messages = rows.map((m) => ({
          id: m.msgid,
          role: m.role,
          text: textOf(m.parts),
          files: filesOf(m.parts),
        }))
        const last = messages[messages.length - 1]
        const complete = last?.role === 'assistant' && last.text.length > 0

        return Response.json({
          threadId: params.threadId,
          title: thread.title,
          complete,
          messages,
        })
      },
    },
  },
})
