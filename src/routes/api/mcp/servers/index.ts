/**
 * /api/mcp/servers — list and create the caller's MCP servers.
 *
 * GET  → { servers } (each with oauthConnected derived from stored secrets)
 * POST → create a server, optionally persisting an API key credential.
 *
 * Identity from the session cookie; every query is scoped by userId.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'
import { z } from 'zod'

export const Route = createFileRoute('/api/mcp/servers/')({
  server: {
    handlers: {
      GET: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const {
          listUserMcpServers,
        } = await import('#/lib/db/mcp-servers.ts')
        const { hasMcpSecret } = await import('#/lib/mcp/secrets.ts')

        const servers = await listUserMcpServers(userId)
        const serversOut = await Promise.all(
          servers.map(async s => ({
            id: s.id,
            catalogId: s.catalogId,
            name: s.name,
            transportType: s.transportType,
            url: s.url,
            authType: s.authType,
            isEnabled: s.isEnabled,
            disabledTools: s.disabledTools ?? [],
            lastTestedAt: s.lastTestedAt?.toISOString() ?? null,
            lastError: s.lastError,
            negotiatedProtocolVersion: s.negotiatedProtocolVersion,
            sessionDependence: s.sessionDependence,
            oauthConnected:
              s.authType === 'oauth' ? await hasMcpSecret(userId, s.id) : undefined,
            createdAt: s.createdAt.toISOString(),
            updatedAt: s.updatedAt.toISOString(),
          })),
        )

        return Response.json({ servers: serversOut })
      },

      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const bodySchema = z
          .object({
            name: z.string().min(1),
            url: z.string().url(),
            transportType: z.enum(['http', 'sse']).default('http'),
            authType: z.enum(['none', 'apiKey', 'oauth']),
            catalogId: z.string().nullable().optional(),
            apiKey: z.string().optional(),
            headerName: z.string().optional(),
          })
          .strict()

        let input: z.infer<typeof bodySchema>
        try {
          input = bodySchema.parse(await request.json())
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : 'Invalid body' },
            { status: 400 },
          )
        }

        const {
          createMcpServer,
          serverExists,
        } = await import('#/lib/db/mcp-servers.ts')
        const { saveMcpSecret } = await import('#/lib/mcp/secrets.ts')

        if (await serverExists(userId, { catalogId: input.catalogId, url: input.url })) {
          return Response.json({ error: 'Already connected.' }, { status: 400 })
        }

        const server = await createMcpServer(userId, {
          catalogId: input.catalogId ?? null,
          name: input.name,
          transportType: input.transportType,
          url: input.url,
          authType: input.authType,
        })

        if (input.authType === 'apiKey' && input.apiKey) {
          await saveMcpSecret(userId, server.id, {
            headerName: input.headerName || 'Authorization',
            headerValue:
              (input.headerName || 'Authorization').toLowerCase() === 'authorization'
                ? `Bearer ${input.apiKey}`
                : input.apiKey,
          })
        }

        return Response.json(
          {
            server: {
              id: server.id,
              catalogId: server.catalogId,
              name: server.name,
              url: server.url,
              transportType: server.transportType,
              authType: server.authType,
              isEnabled: true,
              disabledTools: [],
              oauthConnected: false,
            },
          },
          { status: 201 },
        )
      },
    },
  },
})