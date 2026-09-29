/**
 * POST /api/mcp/app-resource — read a `ui://` MCP App resource for rendering.
 *
 * The browser never talks to the MCP server directly. It asks this route, which
 * lazily connects the user's server (cached per request) and reads/normalises
 * the resource via the SDK's `readMCPAppResource` — validating the `ui://`
 * scheme and the MCP Apps MIME type, and decoding text or base64 content.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'
import { readMCPAppResource } from '@ai-sdk/mcp'

export const Route = createFileRoute('/api/mcp/app-resource')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { serverId?: string; uri?: string }
        try {
          body = (await request.json()) as { serverId?: string; uri?: string }
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        if (!body.serverId || typeof body.uri !== 'string') {
          return Response.json({ error: 'serverId and uri are required' }, { status: 400 })
        }

        const { getUserMcpServerById } = await import('#/lib/db/mcp-servers.ts')
        const { getMcpClient } = await import('#/lib/mcp/chat-tools.ts')

        const server = await getUserMcpServerById(userId, body.serverId)
        if (!server) return Response.json({ error: 'Not found' }, { status: 404 })

        const keyed = new Map<string, import('@ai-sdk/mcp').MCPClient>()
        try {
          const client = await getMcpClient(userId, server, keyed)
          // readMCPAppResource rejects non-`ui://` URIs and non-MCP-Apps MIME.
          const resource = await readMCPAppResource({ client, uri: body.uri })
          return Response.json(resource)
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : 'Failed to read MCP App resource' },
            { status: 400 },
          )
        } finally {
          for (const client of keyed.values()) await client.close().catch(() => {})
        }
      },
    },
  },
})