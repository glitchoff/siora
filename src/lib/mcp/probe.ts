/**
 * Live connection test for an MCP endpoint.
 *
 * Shared by the `/api/mcp/test` route and (in principle) verify-on-connect. Kept
 * separate from `scripts/probe-mcp.ts` because that one is a dev tool that walks
 * the whole catalogue, while this is a single user-initiated check.
 *
 * Two things are deliberately kept apart (D19, D23):
 *   - the protocol version the client actually negotiated;
 *   - whether the server is session-dependent.
 * A URL tells you neither, and a `/mcp` path implies neither.
 */

import { createMCPClient, type MCPClientConfig } from '@ai-sdk/mcp'
import { sdkTransport, type CatalogTransport } from './transport'

const TIMEOUT_MS = 15_000

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`Timed out after ${ms / 1000}s`)), ms),
    ),
  ])
}

function statusOf(error: unknown): number | null {
  const e = error as { message?: string; statusCode?: number }
  if (typeof e?.statusCode === 'number') return e.statusCode
  for (const m of (e?.message ?? '').matchAll(/(?:^|[^\d])(\d{3})(?:[^\d]|$)/g)) {
    const n = Number(m[1])
    if (n >= 100 && n <= 599) return n
  }
  return null
}

function explain(error: unknown, status: number | null): string {
  const e = error as { message?: string; responseBody?: string }
  const body = e?.responseBody?.trim().slice(0, 160)
  if (body) return body.replace(/\s+/g, ' ')
  const message = (e?.message ?? 'Unknown error').replace(/\s+/g, ' ')
  return status ? `${message} (HTTP ${status})` : message
}

export interface TestInput {
  url: string
  transport?: CatalogTransport
  /** Sent as `Authorization: Bearer <token>`. Omitted for open endpoints. */
  apiKey?: string
  /** Overrides the transport's default header, e.g. a raw header pair. */
  headerName?: string
}

export interface TestResult {
  ok: boolean
  /** The endpoint answered at all, even if it rejected us. */
  reachable: boolean
  /** Endpoint is provably retired (404/410/451). */
  hardDead: boolean
  status: number | null
  protocol: string | null
  sessionDependence: 'stateless' | 'session-stateful' | 'unknown'
  toolCount: number | null
  tools: string[]
  /** Why a failed call failed, in words a user can act on. */
  message: string
  /** Set when a credential is required before this can be established. */
  needsAuth: boolean
}

export async function testConnection(input: TestInput): Promise<TestResult> {
  const base: TestResult = {
    ok: false,
    reachable: false,
    hardDead: false,
    status: null,
    protocol: null,
    sessionDependence: 'unknown',
    toolCount: null,
    tools: [],
    message: '',
    needsAuth: false,
  }

  let url: URL
  try {
    url = new URL(input.url)
  } catch {
    return { ...base, message: 'That does not look like a valid URL.' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ...base, message: 'Only http and https URLs are supported.' }
  }

  const headers: Record<string, string> = {}
  if (input.apiKey) {
    const name = input.headerName || 'Authorization'
    headers[name] = name.toLowerCase() === 'authorization' ? `Bearer ${input.apiKey}` : input.apiKey
  }

  const config: MCPClientConfig = {
    transport: {
      type: sdkTransport(input.transport ?? 'streamable-http'),
      url: url.toString(),
      // `@ai-sdk/mcp` stores `globalThis.fetch` and calls it as a method, which
      // throws "Illegal invocation" in workerd because `fetch` loses its `this`.
      // It also defaults `redirect: 'error'`, which workerd rejects (it only
      // accepts 'follow' | 'manual'). Both are overridden here for the edge.
      fetch: globalThis.fetch.bind(globalThis),
      redirect: 'follow',
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    },
  }

  let sessionIdIssued = false
  let client: Awaited<ReturnType<typeof createMCPClient>> | undefined
  let status: number | null = null

  try {
    client = await withTimeout(createMCPClient(config), TIMEOUT_MS)
    const tools = await withTimeout(client.tools(), TIMEOUT_MS)
    const protocol = client.initializeResult?.protocolVersion ?? null
    const names = Object.keys(tools)

    return {
      ok: true,
      reachable: true,
      hardDead: false,
      status: null,
      protocol,
      // The SDK never sends a session id under the stateless revision.
      sessionDependence: protocol === '2026-07-28' ? 'stateless' : sessionIdIssued ? 'session-stateful' : 'unknown',
      toolCount: names.length,
      tools: names.slice(0, 50),
      message: names.length === 0 ? 'Connected, but the server exposes no tools.' : 'Connected.',
      needsAuth: false,
    }
  } catch (error) {
    status = statusOf(error)
    const hardDead = status !== null && [404, 410, 451].includes(status)
    const needsAuth = status === 401 || status === 403
    return {
      ...base,
      reachable: !hardDead && status !== null,
      hardDead,
      status,
      message: explain(error, status),
      needsAuth,
    }
  } finally {
    await client?.close().catch(() => {})
  }
}
