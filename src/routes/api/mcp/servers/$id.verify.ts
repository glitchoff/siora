/**
 * /api/mcp/servers/$id/verify — connect to a saved server, list its tools, and
 * persist what was observed.
 *
 * On success records `lastTestedAt`, `negotiatedProtocolVersion`,
 * `sessionDependence` and clears `lastError`; on failure records `lastError`.
 * Unlike `/api/mcp/test`, this is scoped to a saved server and writes history.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/mcp/servers/$id/verify')({
  server: {
    handlers: {
      POST: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getUserMcpServerById, updateMcpServer } = await import(
          '#/lib/db/mcp-servers.ts'
        )
        const { readMcpSecret } = await import('#/lib/mcp/secrets.ts')
        const { testConnection } = await import('#/lib/mcp/probe.ts')
        const { rowToCatalogTransport } = await import('#/lib/mcp/transport.ts')

        const server = await getUserMcpServerById(userId, params.id ?? '')
        if (!server) return Response.json({ error: 'Not found' }, { status: 404 })

        // Resolve a stored credential to a header for the live call.
        let apiKey: string | undefined
        let headerName: string | undefined
        if (server.authType === 'apiKey') {
          const secret = await readMcpSecret(userId, server.id)
          if (secret && 'headerValue' in secret) {
            apiKey = secret.headerValue.replace(/^Bearer\s+/i, '')
            headerName = secret.headerName
          }
        } else if (server.authType === 'oauth') {
          const secret = await readMcpSecret(userId, server.id)
          if (secret && 'accessToken' in secret) {
            apiKey = secret.accessToken
            headerName = 'Authorization'
          }
        }

        const result = await testConnection({
          url: server.url,
          transport: rowToCatalogTransport(server.transportType),
          apiKey,
          headerName,
        })

        if (result.ok) {
          await updateMcpServer(userId, server.id, {
            lastTestedAt: new Date(),
            lastError: null,
            negotiatedProtocolVersion: result.protocol,
            sessionDependence: result.sessionDependence,
          })
          return Response.json({
            ok: true,
            toolCount: result.toolCount,
            toolNames: result.tools,
            protocol: result.protocol,
            sessionDependence: result.sessionDependence,
          })
        }

        await updateMcpServer(userId, server.id, {
          lastTestedAt: new Date(),
          lastError: result.message.slice(0, 500),
        })
        return Response.json({ ok: false, error: result.message }, { status: 400 })
      },
    },
  },
})