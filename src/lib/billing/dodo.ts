/**
 * Dodo Payments client singleton.
 *
 * Wraps the official `dodopayments` SDK. The bearer token and environment come
 * from bindings (`DODO_API_KEY`). The environment flips to `live_mode` in
 * production (same heuristic as the siora-chat reference).
 */
import { DodoPayments } from 'dodopayments'
import { getBindings } from '#/lib/bindings'

let cachedDodo: DodoPayments | null = null

export async function getDodo(): Promise<DodoPayments> {
  if (cachedDodo) return cachedDodo
  const bindings = await getBindings()
  const key = bindings.DODO_API_KEY
  if (!key) throw new Error('DODO_API_KEY is not configured')

  // DODO_ENVIRONMENT wins when set; otherwise flip to live in production.
  const explicit = bindings.DODO_ENVIRONMENT as 'test_mode' | 'live_mode' | undefined
  const isProd = typeof process !== 'undefined' && process.env.NODE_ENV === 'production'
  const environment = explicit ?? (isProd ? 'live_mode' : 'test_mode')

  cachedDodo = new DodoPayments({
    bearerToken: key,
    webhookKey: bindings.DODO_WEBHOOK_SECRET ?? undefined,
    environment,
  })
  return cachedDodo
}

/** The app origin for Dodo return URLs, derived from the request. */
export function appOrigin(request: Request): string {
  const proto = request.headers.get('x-forwarded-proto') ?? 'https'
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!host) return 'http://localhost:3000'
  return `${proto}://${host}`
}