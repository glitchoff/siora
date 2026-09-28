/**
 * /api/mcp/servers/$id/oauth/disconnect — clear the stored OAuth tokens but keep
 * the server row (so the user can re-auth without re-adding).
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/mcp/servers/$id/oauth/disconnect')({
  server: {
    handlers: {
      POST: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getUserMcpServerById } = await import('#/lib/db/mcp-servers.ts')
        const { deleteMcpSecret } = await import('#/lib/mcp/secrets.ts')

        const server = await getUserMcpServerById(userId, params.id ?? '')
        if (!server) return Response.json({ error: 'Not found' }, { status: 404 })

        await deleteMcpSecret(userId, server.id)
        return Response.json({ success: true })
      },
    },
  },
})