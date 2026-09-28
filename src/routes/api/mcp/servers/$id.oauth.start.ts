/**
 * /api/mcp/servers/$id/oauth/start — begin the OAuth flow for a managed server.
 *
 * Returns `{ authorizationUrl }`; the client redirects there in a new tab. The
 * PKCE verifier + state live in Redis until the callback lands.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/mcp/servers/$id/oauth/start')({
  server: {
    handlers: {
      POST: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getUserMcpServerById } = await import('#/lib/db/mcp-servers.ts')
        const { buildOauthAuthorizationUrl } = await import('#/lib/mcp/oauth.ts')

        const server = await getUserMcpServerById(userId, params.id ?? '')
        if (!server) return Response.json({ error: 'Not found' }, { status: 404 })
        if (server.authType !== 'oauth') {
          return Response.json({ error: 'Server is not OAuth' }, { status: 400 })
        }

        try {
          const { authorizationUrl } = await buildOauthAuthorizationUrl(
            {
              serverId: server.id,
              catalogId: server.catalogId,
              url: server.url,
              userId,
              transportType: server.transportType,
            },
            new URL(request.url).origin,
          )
          return Response.json({ authorizationUrl })
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : 'Failed to start OAuth' },
            { status: 500 },
          )
        }
      },
    },
  },
})