/**
 * POST /api/billing/checkout — create a one-time credit top-up checkout.
 *
 * Body: `{ packKey: string }` — one of `CREDIT_PACKS`.
 *
 * Top-ups are an add-on for existing subscribers, not a way in. A user who is
 * not on an active Pro plan is refused here, so nobody can buy credits and
 * expect them to work without the plan that spends them.
 *
 * Every pack reuses the single `pay_what_you_want` Dodo product; the fixed
 * amount is passed in the cart item, so no per-pack product ids are needed.
 * Credits are granted on the payment webhook.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'
import { getCreditPack } from '#/lib/billing/config.ts'

export const Route = createFileRoute('/api/billing/checkout')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let packKey: string
        try {
          const body = (await request.json()) as { packKey?: unknown }
          if (typeof body.packKey !== 'string') {
            return Response.json({ error: 'packKey required' }, { status: 400 })
          }
          packKey = body.packKey
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const pack = getCreditPack(packKey)
        if (!pack) {
          return Response.json({ error: 'Unknown credit pack' }, { status: 400 })
        }

        // Top-ups are for subscribers only. Checked server-side because the
        // client can call this route directly.
        const { getActivePlan } = await import('#/lib/billing/subscriptions.ts')
        const plan = await getActivePlan(userId)
        if (!plan) {
          return Response.json(
            { error: 'Top-ups are available to Pro subscribers only' },
            { status: 403 },
          )
        }

        const { getDodo, appOrigin } = await import('#/lib/billing/dodo.ts')
        const dodo = await getDodo()
        const origin = appOrigin(request)

        try {
          const checkout = await dodo.checkoutSessions.create({
            product_cart: [
              {
                product_id: pack.id,
                quantity: 1,
                // pay_what_you_want product: the fixed pack price goes here.
                amount: Math.round(pack.dollars * 100),
              },
            ],
            customer: {
              email: session.user.email ?? undefined,
              name: session.user.name ?? undefined,
            },
            metadata: {
              user_id: userId,
              type: 'credit_purchase',
              pack_id: pack.id,
              pack_key: pack.key,
              amount_usd: String(pack.dollars),
              credits: String(pack.credits),
            },
            return_url: `${origin}/pricing?checkout=complete`,
          })

          if (!checkout.checkout_url) {
            return Response.json({ error: 'Checkout URL not returned' }, { status: 502 })
          }
          return Response.json({
            sessionId: checkout.session_id,
            checkoutUrl: checkout.checkout_url,
            credits: pack.credits,
          })
        } catch (err) {
          console.error('[billing/checkout] Dodo error:', err)
          return Response.json({ error: 'Failed to create checkout' }, { status: 500 })
        }
      },
    },
  },
})
