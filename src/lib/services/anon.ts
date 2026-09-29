import { Ratelimit } from '@upstash/ratelimit'
import { getRedis } from '#/lib/mcp/redis.ts'
import { createLogger } from '#/lib/logger'

/**
 * Anonymous (guest) chat rate limit.
 *
 * Guests have no account, so the only stable identifier is the client IP. This
 * is a soft abuse brake, not a security boundary — a determined user changes IPs
 * — so every failure path **fails open**: a missing Redis config or a transient
 * Redis error must never take the guest experience down.
 *
 * Ported from siora-chat `lib/services/anon.ts` (10 chats / 7 days, sliding
 * window). The reference used `@/lib/services/redis`; we reuse the Redis module
 * built for TICKET-011 (`#//lib/mcp/redis.ts`) rather than adding a second
 * client.
 */

const log = createLogger('anon', 'ratelimit')

/** Chats allowed per window, and the window itself. */
export const ANON_RATE_LIMIT = 10
export const ANON_RATE_WINDOW = '7d'

let ratelimitInstance: Ratelimit | null = null
let limiterResolved = false

/** `getRedis()` is async here, so the limiter is built on first use. */
async function getRateLimiter(): Promise<Ratelimit | null> {
  if (limiterResolved) return ratelimitInstance

  const redis = await getRedis()
  limiterResolved = true
  if (!redis) return null

  ratelimitInstance = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(ANON_RATE_LIMIT, ANON_RATE_WINDOW),
    analytics: true,
    prefix: 'ratelimit:anon-guest',
  })
  return ratelimitInstance
}

export interface AnonRateLimitResult {
  allowed: boolean
  limit?: number
  remaining?: number
  /** Unix ms at which the window frees a slot. */
  reset?: number
  /** Set when the check failed open, for diagnostics. */
  debugError?: string
}

/** Best-effort client IP from the standard proxy headers. */
export function resolveClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]!.trim()
  return req.headers.get('x-real-ip') || req.headers.get('cf-connecting-ip') || '127.0.0.1'
}

/**
 * Checks whether a guest has exceeded their allowance. Fails open on missing
 * Redis configuration and on any evaluation error.
 */
export async function checkAnonRateLimit(req: Request): Promise<AnonRateLimitResult> {
  const limiter = await getRateLimiter()
  if (!limiter) {
    log.warn('Redis not configured — guest rate limiting disabled (failing open)')
    return { allowed: true }
  }

  try {
    const ip = resolveClientIp(req)
    const result = await limiter.limit(`anon:${ip}`)

    log.info(
      `guest rate limit ip=${ip} allowed=${result.success} remaining=${result.remaining}/${result.limit} reset=${result.reset}`,
    )

    return {
      allowed: result.success,
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
    }
  } catch (error) {
    log.error('rate limit evaluation failed, failing open', error)
    return { allowed: true, debugError: error instanceof Error ? error.message : String(error) }
  }
}
