/**
 * POST /api/sandbox/tasks/cancel — stop a background task.
 *
 * Deliberately not routed through the model: clicking Cancel must not cost a
 * step or wait for a turn. It goes client → this route → the Sandbox DO, which
 * kills the process group.
 *
 * A flat path (rather than `/sandbox/$threadId/tasks/$taskId/cancel`) so the
 * route tree stays compatible with the committed generated tree; ids travel in
 * the body.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'
import { SandboxSession } from '#/lib/sandbox/session'

export const Route = createFileRoute('/api/sandbox/tasks/cancel')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        let body: { threadId?: string; taskId?: string }
        try {
          body = (await request.json()) as { threadId?: string; taskId?: string }
        } catch {
          return Response.json({ error: 'Invalid JSON' }, { status: 400 })
        }
        const { threadId, taskId } = body
        if (!threadId || !taskId) {
          return Response.json({ error: 'Missing threadId or taskId' }, { status: 400 })
        }

        try {
          // The Sandbox DO is keyed by threadId, so this reaches the same
          // container the task runs in.
          const sandbox = new SandboxSession(userId, threadId)
          const result = await sandbox.taskCancel(taskId)
          return Response.json(result)
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          return Response.json({ error: msg }, { status: 500 })
        }
      },
    },
  },
})
