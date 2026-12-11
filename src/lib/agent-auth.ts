/**
 * Agent API auth — a single bearer token for machine callers (an AI agent,
 * a script, CI) acting as the throwaway agent account, without a browser
 * session cookie.
 *
 * Token lives in `AGENT_API_KEY` (Workers secret in prod; `.env.agent`
 * locally, gitignored). Unset token = endpoint disabled (fail closed).
 * The identity is always the agent test user — never a real human's id —
 * so a leaked token can only spend the agent account's allowance.
 *
 * This is the product form of the cookie flow in
 * `.memory/guide/agent-test-account.md`, for callers that can't hold cookies.
 */
import { getBindings } from '#/lib/bindings.ts'

/** The throwaway agent account (see guide/agent-test-account.md). */
export const AGENT_USER_ID = 'agenttestuser000000000000000000'
export const AGENT_EMAIL = 'agent@siora.test'

export async function getAgentApiKey(): Promise<string | null> {
  const b = await getBindings()
  const key = (b as { AGENT_API_KEY?: string }).AGENT_API_KEY
  return key && key.length >= 16 ? key : null
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** True when the request carries `Authorization: Bearer <AGENT_API_KEY>`. */
export async function verifyAgentRequest(request: Request): Promise<boolean> {
  const expected = await getAgentApiKey()
  if (!expected) return false
  const header = request.headers.get('authorization') ?? ''
  const [scheme, token] = header.split(' ', 2)
  if (scheme.toLowerCase() !== 'bearer' || !token) return false
  return timingSafeEqual(token.trim(), expected)
}

export function agentUnauthorized(): Response {
  return Response.json({ error: 'Unauthorized: agent API token required' }, { status: 401 })
}
