/**
 * /api/mcp/policies — manage the caller's MCP tool approval policies.
 *
 * GET    → { policies } (each joined with server name)
 * POST   → create/update a policy for a (server, tool) triple.
 * DELETE → remove a policy by id (scoped to the owning user).
 *
 * Identity from the session cookie; every query is scoped by userId.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/mcp/policies')({
  server: {
    handlers: {
      GET: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { listMcpPolicies } = await import('#/lib/db/mcp-policy.ts')
        const policies = await listMcpPolicies(userId)
        return Response.json({
          policies: policies.map(p => ({
            id: p.id,
            serverId: p.serverId,
            serverName: p.serverName,
            toolName: p.toolName,
            action: p.action,
            updatedAt: p.updatedAt?.toISOString() ?? null,
          })),
        })
      },

      DELETE: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let id: string
        try {
          const body = (await request.json()) as { id?: string }
          id = body.id ?? ''
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        if (!id) return Response.json({ error: 'id is required' }, { status: 400 })

        const { deleteMcpToolPolicy } = await import('#/lib/db/mcp-policy.ts')
        await deleteMcpToolPolicy(userId, id)
        return Response.json({ success: true })
      },

      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let serverId: string
        let toolName: string
        let action: 'always' | 'deny'
        try {
          const body = (await request.json()) as {
            serverId?: unknown
            toolName?: unknown
            action?: unknown
          }
          if (
            typeof body.serverId !== 'string' ||
            typeof body.toolName !== 'string' ||
            !body.toolName.trim() ||
            (body.action !== 'always' && body.action !== 'deny')
          ) {
            return Response.json(
              { error: 'serverId, toolName and action (always|deny) are required' },
              { status: 400 },
            )
          }
          serverId = body.serverId
          toolName = body.toolName.trim()
          action = body.action
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const { upsertMcpToolPolicy } = await import('#/lib/db/mcp-policy.ts')
        await upsertMcpToolPolicy(userId, serverId, toolName, action)
        return Response.json({ success: true })
      },
    },
  },
})