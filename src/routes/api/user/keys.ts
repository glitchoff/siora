/**
 * /api/user/keys — BYOK provider credentials.
 *
 * GET    → { connected: string[] }  providers with a stored key. Never the key.
 * POST   { provider, apiKey, accountId? } → verify with the provider, store it.
 * DELETE ?provider=… → remove the key AND the models registered against it.
 *
 * The key is write-only: it goes in, it never comes back. The UI only ever
 * learns *whether* a provider is connected.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/user/keys')({
  server: {
    handlers: {
      GET: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { listConnectedProviders } = await import('#/lib/ai/byok.ts')
        return Response.json({ connected: await listConnectedProviders(userId) })
      },

      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { provider?: unknown; apiKey?: unknown; accountId?: unknown }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const provider = typeof body.provider === 'string' ? body.provider : ''
        const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
        const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : undefined

        if (!provider || !apiKey) {
          return Response.json({ error: 'provider and apiKey are required' }, { status: 400 })
        }

        const { getProvider, testProviderKey, saveProviderKey } = await import('#/lib/ai/byok.ts')
        const def = getProvider(provider)
        if (!def) return Response.json({ error: 'Unknown provider' }, { status: 400 })

        // Verify before storing: a saved-but-wrong key produces a model that
        // fails at chat time, which is a much worse place to discover it.
        const test = await testProviderKey(provider, apiKey, accountId)
        if (!test.ok) return Response.json({ error: test.message }, { status: 400 })

        await saveProviderKey(userId, provider, apiKey, { accountId })
        return Response.json({ success: true, provider })
      },

      DELETE: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const provider = new URL(request.url).searchParams.get('provider')
        if (!provider) return Response.json({ error: 'provider is required' }, { status: 400 })

        const { deleteProviderKey } = await import('#/lib/ai/byok.ts')
        await deleteProviderKey(userId, provider)
        return Response.json({ success: true })
      },
    },
  },
})
