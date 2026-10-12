/**
 * POST /api/billing/subscribe — create the Pro plan subscription checkout.
 *
 * Body: {} → returns a Dodo checkout URL that subscribes the user to the
 * Pro plan ($9.99/month, 1000 credits/month, auto-renew, uncapped rollover).
 * The monthly credit deposit happens on the `subscription.active` /
 * `subscription.renewed` webhooks.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'
import { PRO_PLAN } from '#/lib/billing/config.ts'

export const Route = createFileRoute('/api/billing/subscribe')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getDodo, appOrigin } = await import('#/lib/billing/dodo.ts')
        const dodo = await getDodo()
        const origin = appOrigin(request)

        try {
          const checkout = await dodo.checkoutSessions.create({
            product_cart: [{ product_id: PRO_PLAN.id, quantity: 1 }],
            customer: {
              email: session.user.email ?? undefined,
              name: session.user.name ?? undefined,
            },
            subscription_data: { trial_period_days: 0 },
            metadata: {
              user_id: userId,
              type: 'plan_subscription',
              plan: 'pro',
            },
            return_url: `${origin}/pricing?subscribe=complete`,
          })

          if (!checkout.checkout_url) {
            return Response.json({ error: 'Checkout URL not returned' }, { status: 502 })
          }
          return Response.json({
            sessionId: checkout.session_id,
            checkoutUrl: checkout.checkout_url,
          })
        } catch (err) {
          console.error('[billing/subscribe] Dodo error:', err)
          return Response.json({ error: 'Failed to create subscription' }, { status: 500 })
        }
      },
    },
  },
})