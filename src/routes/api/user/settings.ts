/**
 * /api/user/settings — persist the caller's settings (enabled skills).
 *
 * PATCH  { skills: string[] } → upserts `user_settings.skills`.
 * GET    → { skills } (the resolved enabled set; core defaults when unset).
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

        const { getEnabledSkillIds } = await import('#/lib/db/user-settings.ts')
        const skills = await getEnabledSkillIds(userId)
        return Response.json({ skills })
      },

      PATCH: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let skills: string[]
        try {
          const body = (await request.json()) as { skills?: unknown }
          if (!Array.isArray(body.skills) || body.skills.some((s) => typeof s !== 'string')) {
            return Response.json({ error: 'skills must be an array of strings' }, { status: 400 })
          }
          skills = body.skills
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        // Only catalog skills may be enabled — ignore anything unknown.
        const { SKILL_CATALOG } = await import('#/lib/skills/catalog.ts')
        const known = new Set(SKILL_CATALOG.map((s) => s.skillId))
        const filtered = skills.filter((s) => known.has(s))

        const { updateUserSettings } = await import('#/lib/db/user-settings.ts')
        await updateUserSettings(userId, { skills: filtered })
        return Response.json({ success: true, skills: filtered })
      },
    },
  },
})