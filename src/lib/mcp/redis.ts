/**
 * Redis — short-lived MCP OAuth state (PKCE verifier) between redirect-out and
 * callback-in. Deliberately scoped: this is the only thing Redis is used for in
 * this feature (see spec 03 — Redis keys). Resumable-stream elicitation is a
 * separate feature.
 */
import { Redis } from '@upstash/redis'
import { getBindings } from '#/lib/bindings.ts'

let cached: Redis | null = null

export interface OauthStatePayload {
  serverId: string
  verifier: string
  issuer: string
  /** RFC 8707 resource indicator — the MCP server URL, required by most ASes. */
  resource?: string
  redirectUri?: string
  tokenEndpoint?: string
  clientId?: string
  clientSecret?: string
  scope?: string
}

export async function getRedis(): Promise<Redis | null> {
  const b = await getBindings()
  const url = b.REDIS_URL?.trim()
  const token = b.REDIS_API_KEY?.trim()
  if (!url || !token) return null
  if (!cached) cached = new Redis({ url, token })
  return cached
}

const STATE_PREFIX = 'siora:mcp:oauth:'
const STATE_TTL_SECONDS = 600 // 10 min

export async function setOauthState(state: string, payload: OauthStatePayload): Promise<boolean> {
  const redis = await getRedis()
  if (!redis) return false
  await redis.set(`${STATE_PREFIX}${state}`, JSON.stringify(payload), { ex: STATE_TTL_SECONDS })
  return true
}

export async function getOauthState(state: string): Promise<OauthStatePayload | null> {
  const redis = await getRedis()
  if (!redis) return null
  const raw = await redis.get<string>(`${STATE_PREFIX}${state}`)
  if (!raw) return null
  // `@upstash/redis` auto-deserialises by default, so `get` may already return the
  // parsed object rather than the raw JSON string. Handle both.
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as OauthStatePayload
    } catch {
      return null
    }
  }
  return raw as OauthStatePayload
}

export async function deleteOauthState(state: string): Promise<void> {
  const redis = await getRedis()
  if (!redis) return
  await redis.del(`${STATE_PREFIX}${state}`)
}