/**
 * POST /api/billing/cancel — cancel the user's active subscription at period
 * end (keeps access + credits until the current billing cycle ends).
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/billing/cancel')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getDodo } = await import('#/lib/billing/dodo.ts')
        const { getActiveSubscriptionId } = await import('#/lib/billing/subscriptions.ts')
        const subscriptionId = await getActiveSubscriptionId(userId)
        if (!subscriptionId) {
          return Response.json({ error: 'No active subscription' }, { status: 400 })
        }

        const dodo = await getDodo()
        try {
          await dodo.subscriptions.update(subscriptionId, {
            cancel_at_next_billing_date: true,
            cancel_reason: 'cancelled_by_customer',
          })
          return Response.json({ success: true })
        } catch (err) {
          console.error('[billing/cancel] Dodo error:', err)
          return Response.json({ error: 'Failed to cancel subscription' }, { status: 500 })
        }
      },
    },
  },
})