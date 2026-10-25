/**
 * POST /api/billing/webhook — Dodo Payments webhook.
 *
 * Verifies the standard-webhooks signature, then dispatches:
 *   - `payment.succeeded`      → grant one-time PAYG credits (TICKET-027)
 *   - `subscription.*` events  → upsert `dodosubscription`/`subscriptions`
 *                                and deposit monthly plan credits (TICKET-028)
 *
 * The webhook URL must be registered in Dodo as
 * `{origin}/api/billing/webhook`.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { creditsForUsd } from '#/lib/billing/config.ts'
import { Webhook } from 'standardwebhooks'

export const Route = createFileRoute('/api/billing/webhook')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const raw = await request.text()
        if (!raw) return Response.json({ error: 'Empty body' }, { status: 400 })

        const { getDodoWebhookKey } = await import('#/lib/billing/webhook-secret.ts')
        const secret = await getDodoWebhookKey()
        if (!secret) {
          console.error('[billing/webhook] DODO_WEBHOOK_SECRET not configured')
          return Response.json({ error: 'Webhook not configured' }, { status: 500 })
        }

        let payload: unknown
        try {
          const hook = new Webhook(secret)
          payload = hook.verify(raw, webhookHeaders(request.headers), { jsonParse: true })
        } catch (err) {
          console.error('[billing/webhook] signature verification failed:', err)
          return Response.json({ error: 'Invalid signature' }, { status: 401 })
        }

        const data = (payload as { type?: string; data?: unknown }) ?? {}
        const type = data.type ?? ''

        try {
          if (type === 'payment.succeeded') {
            await handlePaymentSucceeded(data.data as Record<string, unknown>)
          } else if (type.startsWith('subscription.')) {
            const { handleSubscriptionEvent } = await import('#/lib/billing/subscriptions.ts')
            await handleSubscriptionEvent(type, data.data as Record<string, unknown>)
          }
          // Unknown / irrelevant events (refund, dispute, credit.*, etc.) are
          // acknowledged without action.
        } catch (err) {
          console.error('[billing/webhook] handler error:', err)
          return Response.json({ error: 'Internal error' }, { status: 500 })
        }

        return Response.json({ received: true })
      },
    },
  },
})

/** Standard-Webhooks required headers. */
function webhookHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {}
  for (const name of ['webhook-id', 'webhook-timestamp', 'webhook-signature']) {
    const v = headers.get(name)
    if (v) out[name] = v
  }
  return out
}

async function handlePaymentSucceeded(payment: Record<string, unknown>): Promise<void> {
  const metadata = (payment.metadata ?? {}) as Record<string, unknown>
  const userId = typeof metadata.user_id === 'string' ? metadata.user_id : null
  if (!userId) {
    console.error('[billing/webhook] payment.succeeded missing metadata.user_id')
    return
  }

  const paymentId = typeof payment.payment_id === 'string' ? payment.payment_id : null
  if (!paymentId) {
    console.error('[billing/webhook] payment.succeeded missing payment_id')
    return
  }

  // Credits come from the checkout metadata, which is computed from the pack
  // (`pack.credits`), so the webhook never re-derives them from the price and
  // cannot drift from CREDITS_PER_USD. Only fall back to the payment total when
  // the metadata is missing.
  const creditsFromMeta = Number(metadata.credits)
  const credits = Number.isFinite(creditsFromMeta) && creditsFromMeta > 0
    ? creditsFromMeta
    : creditsForUsd(Number(payment.total_amount) / 100)

  const { fulfillCreditPurchase } = await import('#/lib/billing/purchases.ts')
  await fulfillCreditPurchase({
    userId,
    productId: typeof metadata.pack_id === 'string' ? metadata.pack_id : '',
    paymentId,
    credits,
    amount: Number(payment.total_amount) || 0,
    currency: typeof payment.currency === 'string' ? payment.currency : 'USD',
    // Persist the Dodo customer id (present on payment webhook payloads) so the
    // billing portal can be opened even for PAYG-only users.
    customerId: typeof payment.customer_id === 'string' ? payment.customer_id : null,
    metadata,
  })
}