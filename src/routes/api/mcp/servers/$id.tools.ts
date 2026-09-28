/**
 * /api/mcp/servers/$id/tools — list the tools a saved server exposes.
 *
 * Uses the stored credential when present. This is a live connect, so it is
 * slower than the cached row and is meant for the "view tools" action.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/mcp/servers/$id/tools')({
  server: {
    handlers: {
      GET: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getUserMcpServerById } = await import('#/lib/db/mcp-servers.ts')
        const { readMcpSecret } = await import('#/lib/mcp/secrets.ts')
        const { testConnection } = await import('#/lib/mcp/probe.ts')
        const { rowToCatalogTransport } = await import('#/lib/mcp/transport.ts')

        const server = await getUserMcpServerById(userId, params.id ?? '')
        if (!server) return Response.json({ error: 'Not found' }, { status: 404 })

        let apiKey: string | undefined
        let headerName: string | undefined
        if (server.authType !== 'none') {
          const secret = await readMcpSecret(userId, server.id)
          if (secret) {
            if ('headerValue' in secret) {
              apiKey = secret.headerValue.replace(/^Bearer\s+/i, '')
              headerName = secret.headerName
            } else if (secret.accessToken) {
              apiKey = secret.accessToken
              headerName = 'Authorization'
            }
          }
        }

        const result = await testConnection({
          url: server.url,
          transport: rowToCatalogTransport(server.transportType),
          apiKey,
          headerName,
        })

        if (!result.ok) {
          return Response.json({ error: result.message }, { status: 400 })
        }
        return Response.json({ tools: result.tools, toolCount: result.toolCount })
      },
    },
  },
})