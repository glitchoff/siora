import { createFileRoute } from '@tanstack/react-router'

/** Session-aware identity. Reads the better-auth cookie from the request: a
 *  signed-in user is returned when present, otherwise an anonymous profile.
 *  Never errors — the app degrades to the anon (guest) experience. */
export const Route = createFileRoute('/api/me')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getSession } = await import('#/lib/auth')
        // Detected at the edge from the connection. Only available on the
        // original request — never on a DO subrequest — so this is the one
        // place the client can learn it. Null locally (no `cf`).
        const country =
          ((request as { cf?: { country?: string } }).cf?.country ?? null) || null

        try {
          const session = await getSession(request.headers)

          if (session) {
            const { id, name, email, emailVerified, image, createdAt, updatedAt } = session.user

            // Fold the caller's MCP servers in so the client's first /api/me
            // call seeds both the user store and the MCP store in one request.
            const { listUserMcpServers } = await import('#/lib/db/mcp-servers.ts')
            const { hasMcpSecret } = await import('#/lib/mcp/secrets.ts')

            const rows = await listUserMcpServers(id)
            const servers = await Promise.all(
              rows.map(async s => ({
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
                  s.authType === 'oauth' ? await hasMcpSecret(id, s.id) : undefined,
                createdAt: s.createdAt.toISOString(),
                updatedAt: s.updatedAt.toISOString(),
              })),
            )

            // Today's per-feature usage counts, best-effort.
            const { getFeatureUsageToday } = await import('#/lib/services/feature-usage')
            const featureUsage = await getFeatureUsageToday(id).catch(() => ({}))

            // The user's enabled skills (core defaults when never customized).
            const { getEnabledSkillIds } = await import('#/lib/db/user-settings.ts')
            const enabledSkills = await getEnabledSkillIds(id).catch(() => [])

            // Credit balance + active subscription (best-effort).
            const { getBalance } = await import('#/lib/billing/credits.ts')
            const { getActivePlan } = await import('#/lib/billing/subscriptions.ts')
            const credits = await getBalance(id).catch(() => 0)
            const plan = await getActivePlan(id).catch(() => null)

            // The user's enabled agents (≤5) + recent, for the composer + /agents.
            const { listEnabledAgentIds, listRecentAgentIds } = await import('#/lib/db/user-agents.ts')
            const [enabledAgents, recentAgents] = await Promise.all([
              listEnabledAgentIds(id).catch(() => []),
              listRecentAgentIds(id, 8).catch(() => []),
            ])

            // The user's registered BYOK models. Seeded here rather than fetched
            // separately so the model picker can name a BYOK model on first
            // paint — a separate request resolved after the picker had already
            // fallen back to the default model's name.
            const { listUserModels, toSioraModel } = await import('#/lib/ai/byok.ts')
            const byokModels = await listUserModels(id)
              .then(rows => rows.map(toSioraModel))
              .catch(() => [])

            return Response.json({
              user: { id, name, email, emailVerified, image, createdAt, updatedAt },
              featureUsage,
              mcp: { servers },
              settings: { skills: enabledSkills },
              country,
              agents: { enabled: enabledAgents, recent: recentAgents },
              billing: { credits, plan },
              byokModels,
            })
          }
        } catch {
          // fall through to anon
        }

        const now = new Date().toISOString()
        return Response.json({
          user: {
            id: 'demo',
            name: 'User',
            email: 'anon@sioralabs.com',
            emailVerified: true,
            anon: true,
            createdAt: now,
            updatedAt: now,
          },
          country,
          mcp: { servers: [] },
        })
      },
    },
  },
})