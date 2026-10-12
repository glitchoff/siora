/**
 * POST /api/billing/checkout — create a one-time PAYG credit checkout.
 *
 * Body: { amount: number } — the USD amount to buy, must be ≥ $5.
 *
 * Credits = `amount × CREDITS_PER_USD`. Returns a Dodo checkout URL the client
 * redirects to; credits are granted on the payment webhook.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'
import {
  CREDIT_PACKS,
  MIN_ARBITRARY_PURCHASE_USD,
  creditsForUsd,
} from '#/lib/billing/config.ts'

export const Route = createFileRoute('/api/billing/checkout')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let amount: number
        try {
          const body = (await request.json()) as { amount?: unknown }
          if (typeof body.amount !== 'number' || !Number.isFinite(body.amount)) {
            return Response.json({ error: 'amount required' }, { status: 400 })
          }
          amount = body.amount
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        if (amount < MIN_ARBITRARY_PURCHASE_USD) {
          return Response.json(
            { error: `Minimum purchase is $${MIN_ARBITRARY_PURCHASE_USD}` },
            { status: 400 },
          )
        }

        // The single dynamic-amount product.
        const pack = CREDIT_PACKS[0]
        const chargedUsd = Math.round(amount * 100) / 100 // round to cents
        const credits = creditsForUsd(chargedUsd)

        const { getDodo, appOrigin } = await import('#/lib/billing/dodo.ts')
        const dodo = await getDodo()
        const origin = appOrigin(request)

        try {
          const checkout = await dodo.checkoutSessions.create({
            product_cart: [
              {
                product_id: pack.id,
                quantity: 1,
                // pay_what_you_want product: pass the amount in the cart item.
                amount: Math.round(chargedUsd * 100),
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
              amount_usd: String(chargedUsd),
              credits: String(credits),
            },
            return_url: `${origin}/pricing?checkout=complete`,
          })

          if (!checkout.checkout_url) {
            return Response.json({ error: 'Checkout URL not returned' }, { status: 502 })
          }
          return Response.json({
            sessionId: checkout.session_id,
            checkoutUrl: checkout.checkout_url,
            credits,
          })
        } catch (err) {
          console.error('[billing/checkout] Dodo error:', err)
          return Response.json({ error: 'Failed to create checkout' }, { status: 500 })
        }
      },
    },
  },
})