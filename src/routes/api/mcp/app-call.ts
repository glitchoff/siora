/**
 * POST /api/mcp/app-call — proxy an app-initiated MCP tool call.
 *
 * The iframe cannot connect to the MCP server directly — it sends JSON-RPC to
 * our host, and the host decides what is allowed. We re-derive the app-visible
 * set server-side (via `splitMCPAppTools`) and refuse with 403 when the
 * requested tool is not in it, rather than trusting the iframe's assertion.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'
import { splitMCPAppTools } from '@ai-sdk/mcp'

export const Route = createFileRoute('/api/mcp/app-call')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { serverId?: string; name?: string; arguments?: Record<string, unknown> }
        try {
          body = (await request.json()) as {
            serverId?: string
            name?: string
            arguments?: Record<string, unknown>
          }
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        if (!body.serverId || typeof body.name !== 'string') {
          return Response.json({ error: 'serverId and name are required' }, { status: 400 })
        }

        const { getUserMcpServerById } = await import('#/lib/db/mcp-servers.ts')
        const { getMcpClient } = await import('#/lib/mcp/chat-tools.ts')

        const server = await getUserMcpServerById(userId, body.serverId)
        if (!server) return Response.json({ error: 'Not found' }, { status: 404 })

        const keyed = new Map<string, import('@ai-sdk/mcp').MCPClient>()
        try {
          const client = await getMcpClient(userId, server, keyed)
          const definitions = await client.listTools()
          const { appVisible } = splitMCPAppTools(definitions)
          const isAllowed = appVisible.tools.some((t) => t.name === body.name)
          if (!isAllowed) {
            return Response.json({ error: 'Tool is not app-visible' }, { status: 403 })
          }
          const result = await client.callTool({
            name: body.name,
            arguments: body.arguments ?? {},
          })
          return Response.json(result)
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : 'MCP App tool call failed' },
            { status: 400 },
          )
        } finally {
          for (const client of keyed.values()) await client.close().catch(() => {})
        }
      },
    },
  },
})