/**
 * POST /api/agent/publish — publish an agent-account thread to /s/<slug>.
 *
 * Auth: `Authorization: Bearer <AGENT_API_KEY>`. Body: { threadId }.
 * Returns the public URL — the way an agent ships a finished run (e.g. a
 * 100-prompt demo batch) straight into the /explore directory.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { verifyAgentRequest, agentUnauthorized, AGENT_USER_ID } from '#/lib/agent-auth.ts'
import { publishThread } from '#/lib/db/threads.ts'

export const Route = createFileRoute('/api/agent/publish')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        if (!(await verifyAgentRequest(request))) return agentUnauthorized()

        let body: { threadId?: unknown }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        const threadId = typeof body.threadId === 'string' ? body.threadId : null
        if (!threadId) return Response.json({ error: 'threadId is required' }, { status: 400 })

        const published = await publishThread(AGENT_USER_ID, threadId)
        if (!published) {
          return Response.json({ error: 'Thread not found or has no messages' }, { status: 404 })
        }
        if (published.unchanged) {
          return Response.json({
            ok: true,
            unchanged: true,
            slug: published.slug,
            url: `/s/${published.slug}`,
            version: published.version,
          })
        }
        return Response.json({
          ok: true,
          slug: published.slug,
          url: `/s/${published.slug}`,
          version: published.version,
        })
      },
    },
  },
})
