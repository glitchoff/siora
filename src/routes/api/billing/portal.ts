/**
 * GET /api/billing/portal — create a Dodo customer-portal session for the
 * signed-in user (manage subscription / payment methods / invoices).
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/billing/portal')({
  server: {
    handlers: {
      GET: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getDodo, appOrigin } = await import('#/lib/billing/dodo.ts')
        const { getActiveCustomerId } = await import('#/lib/billing/subscriptions.ts')
        const customerId = await getActiveCustomerId(userId)

        if (!customerId) {
          return Response.json({ error: 'No billing customer found' }, { status: 400 })
        }

        const dodo = await getDodo()
        const origin = appOrigin(request)
        try {
          const portal = await dodo.customers.customerPortal.create(customerId, {
            return_url: `${origin}/pricing`,
          })
          // Redirect the browser straight to the Dodo customer portal. The
          // frontend does `window.location.href = '/api/billing/portal'`, so a
          // 302 keeps it as a navigation rather than surfacing JSON.
          return new Response(null, {
            status: 302,
            headers: { location: portal.link },
          })
        } catch (err) {
          console.error('[billing/portal] Dodo error:', err)
          return Response.json({ error: 'Failed to create portal' }, { status: 500 })
        }
      },
    },
  },
})