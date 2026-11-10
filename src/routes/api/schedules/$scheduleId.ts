import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'

/**
 * /api/schedules/$scheduleId — edit or delete a generic (agent-less) schedule.
 *
 * Agent-bound schedules keep using
 * `/api/agents/$agentId/schedules/$scheduleId`; this route only accepts
 * schedules whose action is a generic prompt, so a generic edit can never
 * rewrite an agent schedule (and vice versa).
 *
 * PATCH  → { trigger?, prompt?, model?, keepHistory?, enabled?, delivery? }
 * DELETE → remove it and its run history
 */
export const Route = createFileRoute('/api/schedules/$scheduleId')({
  server: {
    handlers: {
      PATCH: async ({ request, params }: ServerRouteContext) => {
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
          enabled?: boolean
        }
        try {
          body = await request.json()
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const { getSchedule, isGenericPromptAction, updateSchedule } = await import(
          '#/lib/schedules/service'
        )
        const existing = await getSchedule(userId, params.scheduleId ?? '')
        if (!existing) return Response.json({ error: 'Schedule not found' }, { status: 404 })
        if (!isGenericPromptAction(existing.action)) {
          return Response.json({ error: 'Not a generic schedule' }, { status: 400 })
        }

        // Resuming spends credits and calls a model — subscription only, same
        // as creating one. Disabling is always allowed.
        if (body.enabled !== false) {
          const { hasSubscription } = await import('#/lib/billing/subscriptions.ts')
          if (!(await hasSubscription(userId))) {
            return Response.json(
              { error: 'Scheduled chats are a Pro feature. Subscribe to resume one.' },
              { status: 403 },
            )
          }
        }

        const res = await updateSchedule(userId, params.scheduleId ?? '', {
          trigger: body.trigger,
          // Keep the generic marker when rewriting the prompt, or the partial
          // unique index would start constraining this row.
          action: body.prompt?.trim()
            ? { type: 'prompt', prompt: body.prompt.trim(), generic: true }
            : undefined,
          model: body.model,
          keepHistory: body.keepHistory,
          delivery: body.delivery,
          enabled: body.enabled,
        })
        return res.ok
          ? Response.json({ schedule: res.value })
          : Response.json({ error: res.error }, { status: 400 })
      },

      DELETE: async ({ request, params }: ServerRouteContext) => {
        const { getSession } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getSchedule, isGenericPromptAction, deleteSchedule } = await import(
          '#/lib/schedules/service'
        )
        const existing = await getSchedule(userId, params.scheduleId ?? '')
        if (!existing) return Response.json({ error: 'Schedule not found' }, { status: 404 })
        if (!isGenericPromptAction(existing.action)) {
          return Response.json({ error: 'Not a generic schedule' }, { status: 400 })
        }

        const res = await deleteSchedule(userId, params.scheduleId ?? '')
        return res.ok ? Response.json({ ok: true }) : Response.json({ error: res.error }, { status: 400 })
      },
    },
  },
})
