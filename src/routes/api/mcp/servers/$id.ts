/**
 * /api/mcp/servers/$id — one server owned by the caller.
 *
 * GET    → { server }            (with oauthConnected + credential presence)
 * PATCH  → update fields / toggle isEnabled
 * DELETE → remove row + stored credential
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'
import { z } from 'zod'

export const Route = createFileRoute('/api/mcp/servers/$id')({
  server: {
    handlers: {
      GET: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getUserMcpServerById } = await import('#/lib/db/mcp-servers.ts')
        const { hasMcpSecret } = await import('#/lib/mcp/secrets.ts')

        const server = await getUserMcpServerById(userId, params.id ?? '')
        if (!server) return Response.json({ error: 'Not found' }, { status: 404 })

        return Response.json({
          server: {
            id: server.id,
            catalogId: server.catalogId,
            name: server.name,
            transportType: server.transportType,
            url: server.url,
            authType: server.authType,
            isEnabled: server.isEnabled,
            disabledTools: server.disabledTools ?? [],
            lastTestedAt: server.lastTestedAt?.toISOString() ?? null,
            lastError: server.lastError,
            negotiatedProtocolVersion: server.negotiatedProtocolVersion,
            sessionDependence: server.sessionDependence,
            oauthConnected:
              server.authType === 'oauth'
                ? await hasMcpSecret(userId, server.id)
                : undefined,
          },
        })
      },

      PATCH: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const bodySchema = z
          .object({
            name: z.string().min(1).optional(),
            url: z.string().url().optional(),
            transportType: z.enum(['http', 'sse']).optional(),
            authType: z.enum(['none', 'apiKey', 'oauth']).optional(),
            isEnabled: z.boolean().optional(),
            disabledTools: z.array(z.string()).optional(),
          })
          .strict()

        let body: z.infer<typeof bodySchema>
        try {
          body = bodySchema.parse(await request.json())
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : 'Invalid body' },
            { status: 400 },
          )
        }

        const { updateMcpServer } = await import('#/lib/db/mcp-servers.ts')

        const updated = await updateMcpServer(userId, params.id ?? '', body)
        if (!updated) return Response.json({ error: 'Not found' }, { status: 404 })

        return Response.json({
          server: {
            id: updated.id,
            isEnabled: updated.isEnabled,
            name: updated.name,
            disabledTools: updated.disabledTools ?? [],
          },
        })
      },

      DELETE: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { deleteMcpServer } = await import('#/lib/db/mcp-servers.ts')
        const { deleteMcpSecret } = await import('#/lib/mcp/secrets.ts')

        const ok = await deleteMcpServer(userId, params.id ?? '')
        if (!ok) return Response.json({ error: 'Not found' }, { status: 404 })

        // Best-effort credential cleanup.
        await deleteMcpSecret(userId, params.id ?? '').catch(() => {})

        return Response.json({ success: true })
      },
    },
  },
})