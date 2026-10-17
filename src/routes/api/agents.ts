import { createFileRoute } from '@tanstack/react-router'

/**
 * Per-user agent management (enabled set ≤5 + recent).
 *
 * GET  → the user's enabled + recently-used agent ids.
 * POST → enable/disable an agent by modeId. Enabling respects the 5-cap.
 *
 * Authenticated: anon/guest callers get 401. The catalogue itself is SSG and
 * needs no session — only this per-user layer does.
 */
export const Route = createFileRoute('/api/agents')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getSession } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) {
          return Response.json({ error: 'Sign in required' }, { status: 401 })
        }

        const { listEnabledAgentIds, listRecentAgentIds } = await import('#/lib/db/user-agents.ts')
        const [enabled, recent] = await Promise.all([
          listEnabledAgentIds(userId),
          listRecentAgentIds(userId).catch(() => []),
        ])
        return Response.json({ enabled, recent })
      },

      POST: async ({ request }) => {
        const { getSession } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) {
          return Response.json({ error: 'Sign in required' }, { status: 401 })
        }

        const { getModeConfig } = await import('#/lib/modes/catalog')
        const { enableAgent, disableAgent, MAX_ENABLED_AGENTS } = await import('#/lib/db/user-agents.ts')

        let body: { modeId?: unknown; enabled?: unknown }
        try {
          body = await request.json()
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const modeId = typeof body.modeId === 'string' ? body.modeId : undefined
        if (!modeId) {
          return Response.json({ error: 'Missing modeId' }, { status: 400 })
        }
        // Only known catalogue modes may be enabled — never arbitrary ids.
        if (!getModeConfig(modeId)) {
          return Response.json({ error: 'Unknown agent' }, { status: 404 })
        }

        const wantEnabled = body.enabled !== false

        if (!wantEnabled) {
          const enabled = await disableAgent(userId, modeId)
          return Response.json({ enabled, cap: MAX_ENABLED_AGENTS })
        }

        const result = await enableAgent(userId, modeId)
        if (!result.ok) {
          return Response.json(
            {
              error:
                result.reason === 'cap'
                  ? `You can have up to ${result.cap} active agents. Disable one to add another.`
                  : 'Unknown agent',
              enabled: result.enabled,
              cap: result.cap,
            },
            { status: 409 },
          )
        }
        return Response.json({ enabled: result.enabled, cap: result.cap })
      },
    },
  },
})