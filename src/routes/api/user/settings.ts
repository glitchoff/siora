/**
 * /api/user/settings — persist the caller's settings (enabled skills, memory).
 *
 * PATCH  { skills?: string[], memoryEnabled?: boolean } → upserts the given
 *        fields only; omitted fields are left untouched.
 * GET    → { skills, memoryEnabled } (resolved defaults when unset).
 *
 * Identity from the session cookie; scoped to the owning user.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/user/settings')({
  server: {
    handlers: {
      GET: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getUserSettings } = await import('#/lib/db/user-settings.ts')
        return Response.json(await getUserSettings(userId))
      },

      PATCH: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { skills?: unknown; memoryEnabled?: unknown }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        if (!body || typeof body !== 'object') {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const patch: { skills?: string[]; memoryEnabled?: boolean } = {}

        if (body.skills !== undefined) {
          if (!Array.isArray(body.skills) || body.skills.some((s) => typeof s !== 'string')) {
            return Response.json({ error: 'skills must be an array of strings' }, { status: 400 })
          }
          // Only catalog skills may be enabled — ignore anything unknown.
          const { SKILL_CATALOG } = await import('#/lib/skills/catalog.ts')
          const known = new Set(SKILL_CATALOG.map((s) => s.skillId))
          patch.skills = body.skills.filter((s) => known.has(s))
        }

        if (body.memoryEnabled !== undefined) {
          if (typeof body.memoryEnabled !== 'boolean') {
            return Response.json({ error: 'memoryEnabled must be a boolean' }, { status: 400 })
          }
          patch.memoryEnabled = body.memoryEnabled
        }

        const { updateUserSettings, getUserSettings } = await import('#/lib/db/user-settings.ts')
        if (Object.keys(patch).length) await updateUserSettings(userId, patch)
        return Response.json({ success: true, ...(await getUserSettings(userId)) })
      },
    },
  },
})
