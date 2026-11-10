import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'

/**
 * /api/schedules/create — a generic, agent-less scheduled prompt.
 *
 * The `/schedules` page's "New schedule" button uses this: a recurring prompt
 * that runs in the default mode (Siora) with the user's own sources, with no
 * agent behind it. Agent-bound schedules still go through
 * `/api/agents/$agentId/schedules`.
 *
 * POST { trigger, prompt, model?, keepHistory?, delivery? } → { schedule }
 *
 * NOTE (spa: true): server-only deps are imported dynamically inside handlers.
 */
export const Route = createFileRoute('/api/schedules/create')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const { getSession } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: {
          trigger?: { cadence: 'daily' | 'weekly'; timeLocal: string; weekday?: number; timezone: string }
          prompt?: string
          model?: string
          keepHistory?: boolean
          delivery?: string[]
        }
        try {
          body = await request.json()
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        if (!body.trigger) return Response.json({ error: 'trigger is required' }, { status: 400 })
        if (!body.prompt?.trim()) return Response.json({ error: 'prompt is required' }, { status: 400 })

        // Same infra gate as an agent schedule: unattended compute is
        // subscription-only, never bought with a credit balance.
        const { hasSubscription } = await import('#/lib/billing/subscriptions.ts')
        if (!(await hasSubscription(userId))) {
          return Response.json(
            { error: 'Scheduled chats are a Pro feature. Subscribe to create one.' },
            { status: 403 },
          )
        }

        // Generic schedules run in the default mode — no agent, user's sources.
        const { DEFAULT_MODE_ID } = await import('#/lib/modes/catalog')
        const { createSchedule } = await import('#/lib/schedules/service')
        const res = await createSchedule({
          userId,
          agentId: DEFAULT_MODE_ID,
          trigger: body.trigger,
          action: { type: 'prompt', prompt: body.prompt.trim(), generic: true },
          model: body.model,
          keepHistory: body.keepHistory,
          delivery: body.delivery,
        })
        return res.ok
          ? Response.json({ schedule: res.value })
          : Response.json({ error: res.error }, { status: 400 })
      },
    },
  },
})
