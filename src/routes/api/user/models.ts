/**
 * /api/user/models — the caller's registered BYOK models.
 *
 * GET    → { models: SioraModel[] }  ready to render in the picker.
 * POST   { provider, modelId, name? } → register one model from a connected
 *        provider. Rejects a provider with no key: a model with no credential
 *        can never run, so registering it would only create a broken entry.
 * DELETE ?id=… → unregister one model.
 *
 * Slugs come back as `byok:<rowId>` — the prefix `provider.ts` and the billing
 * gate use to tell a user-owned model from a hosted one.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

/** A user may register a handful of models, not a catalogue. */
const MAX_MODELS_PER_USER = 20

export const Route = createFileRoute('/api/user/models')({
  server: {
    handlers: {
      GET: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ models: [] })

        const { listUserModels, toSioraModel } = await import('#/lib/ai/byok.ts')
        const rows = await listUserModels(userId)
        return Response.json({ models: rows.map(toSioraModel) })
      },

      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { provider?: unknown; modelId?: unknown; name?: unknown }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const provider = typeof body.provider === 'string' ? body.provider : ''
        const modelId = typeof body.modelId === 'string' ? body.modelId.trim() : ''
        const name = typeof body.name === 'string' ? body.name.trim() : ''

        if (!provider || !modelId) {
          return Response.json({ error: 'provider and modelId are required' }, { status: 400 })
        }

        const { getProvider, readProviderKey, listUserModels, toSioraModel } = await import(
          '#/lib/ai/byok.ts'
        )
        const def = getProvider(provider)
        if (!def) return Response.json({ error: 'Unknown provider' }, { status: 400 })

        const cred = await readProviderKey(userId, provider)
        if (!cred) {
          return Response.json(
            { error: `Connect ${def.name} first — no key stored for that provider` },
            { status: 400 },
          )
        }

        const existing = await listUserModels(userId)
        if (existing.length >= MAX_MODELS_PER_USER) {
          return Response.json(
            { error: `You can register up to ${MAX_MODELS_PER_USER} models` },
            { status: 400 },
          )
        }
        if (existing.some(m => m.provider === provider && m.modelId === modelId)) {
          return Response.json({ error: 'That model is already registered' }, { status: 409 })
        }

        const meta = def.models.find(m => m.id === modelId)
        const { getDb } = await import('#/db/index.ts')
        const { models: modelsTable } = await import('#/db/schema.ts')
        const db = await getDb()
        const [row] = await db
          .insert(modelsTable)
          .values({
            userId,
            name: name || meta?.name || modelId,
            modelId,
            provider,
          })
          .returning()

        return Response.json({
          success: true,
          model: toSioraModel({
            id: row.id,
            name: row.name,
            modelId: row.modelId,
            provider: row.provider,
          }),
        })
      },

      DELETE: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const id = new URL(request.url).searchParams.get('id')
        if (!id) return Response.json({ error: 'id is required' }, { status: 400 })

        const { getDb } = await import('#/db/index.ts')
        const { models: modelsTable } = await import('#/db/schema.ts')
        const { and, eq } = await import('drizzle-orm')
        const db = await getDb()
        await db
          .delete(modelsTable)
          .where(and(eq(modelsTable.userId, userId), eq(modelsTable.id, id)))
        return Response.json({ success: true })
      },
    },
  },
})
