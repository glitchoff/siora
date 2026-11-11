/**
 * Probe every catalogue endpoint and record what it actually does.
 *
 * Run:  pnpm exec tsx scripts/probe-mcp.ts [slug ...]
 *
 * Writes `.cache/mcp-probe.json`, which `scripts/build-catalogue.ts` reads. The
 * catalogue is therefore never hand-written: this script asks each endpoint, the
 * generator writes down the answer. See D23.
 *
 * Two independent questions, because a URL answers neither (D19):
 *
 *   1. protocol version  - `client.initializeResult.protocolVersion`, populated
 *                           by `server/discover` (modern) or `initialize` (legacy)
 *   2. session dependence - does a request need correlating with a prior one?
 *                           Signalled by an issued `mcp-session-id`, then confirmed
 *                           behaviourally: a *fresh* client with no carried-over
 *                           session must still work.
 *
 * A 401/403 is a *good* outcome for reachability — the endpoint exists and is
 * gated — but it cannot establish the protocol, so `protocol` stays null.
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createMCPClient } from '@ai-sdk/mcp'
import { SOURCE, EXTRAS, transport, sdkTransport } from './catalogue-source'

const PROBE_CACHE = resolve('.cache/mcp-probe.json')
const TIMEOUT_MS = 15_000
const CONCURRENCY = 8

/**
 * Statuses that mean the endpoint is gone rather than gated. Everything else that
 * produced an HTTP-level error counts as reachable, because a 401 (or even a bare
 * "Missing Bearer token" with no status at all) still proves the host answers.
 */
const GONE_STATUS_CODES = new Set([404, 410, 451])

/** Failures that never reached an HTTP response at all. */
const NETWORK_FAILURE = /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|certificate|TLS|self.signed|timeout \d+ms|getaddrinfo/i

const only = process.argv.slice(2)
const ALL = [...SOURCE, ...EXTRAS]
const targets = only.length ? ALL.filter(s => only.includes(s.id)) : [...ALL]

interface ProbeEntry {
  url: string
  protocol: string | null
  sessionDependence: 'stateless' | 'session-stateful' | 'unknown'
  sessionIdIssued: boolean
  secondRequestOk: boolean
  reachable: boolean
  /** The endpoint is provably gone (404/410/451) rather than merely gated. */
  hardDead: boolean
  statusCode: number | null
  probedAt: string
  note: string
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`timeout ${ms}ms`)), ms)),
  ])
}

function describe(error: unknown): { statusCode: number | null; note: string } {
  const e = error as { message?: string; statusCode?: number; responseBody?: string }
  // Statuses arrive in several shapes: a `statusCode` field, "HTTP 401: …" from the
  // http transport, or a bare "401 Unauthorized" from the SSE transport. Match all
  // three rather than reporting "unknown" and misfiling a gated endpoint as dead.
  let statusCode = typeof e?.statusCode === 'number' ? e.statusCode : null
  if (statusCode === null) {
    for (const match of (e?.message ?? '').matchAll(/(?:^|[^\d])(\d{3})(?:[^\d]|$)/g)) {
      const candidate = Number(match[1])
      if (candidate >= 100 && candidate <= 599) {
        statusCode = candidate
        break
      }
    }
  }
  const body = e?.responseBody?.trim().slice(0, 60)
  const note = body ? `HTTP ${statusCode}: ${body}` : (e?.message ?? 'unknown error').slice(0, 80)
  return { statusCode, note }
}

async function probe(target: (typeof targets)[number]): Promise<ProbeEntry> {
  const url = target.url
  const kind = sdkTransport(transport(url))
  const probedAt = new Date().toISOString().slice(0, 10)
  let sessionIdIssued = false

  // Pass 1: connect, read what was negotiated, list tools.
  let client: Awaited<ReturnType<typeof createMCPClient>> | undefined
  let protocol: string | null = null
  let statusCode: number | null = null
  let note = ''
  let reachable = false

  try {
    client = await withTimeout(
      createMCPClient({
        transport: {
          type: kind,
          url,
          onSessionIdChange: () => {
            sessionIdIssued = true
          },
        },
      }),
      TIMEOUT_MS,
    )
    protocol = client.initializeResult?.protocolVersion ?? null
    await withTimeout(client.tools(), TIMEOUT_MS)
    reachable = true
    note = 'connected'
  } catch (error) {
    const d = describe(error)
    statusCode = d.statusCode
    note = d.note
    // Drop only what is genuinely gone: a retired path, or a failure that never
    // reached HTTP. A 401 — or an app-level "Missing Bearer token" with no status
    // at all — still proves the host answers, so the entry stays.
    const gone = d.statusCode !== null && GONE_STATUS_CODES.has(d.statusCode)
    const neverReached = d.statusCode === null && NETWORK_FAILURE.test(d.note)
    reachable = !gone && !neverReached
  } finally {
    await client?.close().catch(() => {})
  }

  // Pass 2: a brand-new client carrying no session over. If the server needs
  // correlation with a prior request, this is where it shows.
  let secondRequestOk = false
  if (reachable && protocol) {
    try {
      const fresh = await withTimeout(
        createMCPClient({ transport: { type: kind, url } }),
        TIMEOUT_MS,
      )
      await withTimeout(fresh.tools(), TIMEOUT_MS)
      secondRequestOk = true
      await fresh.close()
    } catch {
      secondRequestOk = false
    }
  }

  const sessionDependence: ProbeEntry['sessionDependence'] =
    protocol === '2026-07-28'
      ? 'stateless'
      : !protocol
        ? 'unknown'
        : sessionIdIssued && !secondRequestOk
          ? 'session-stateful'
          : secondRequestOk
            ? 'stateless'
            : 'unknown'

  return {
    url,
    protocol,
    sessionDependence,
    sessionIdIssued,
    secondRequestOk,
    reachable,
    hardDead: statusCode !== null && GONE_STATUS_CODES.has(statusCode),
    statusCode,
    probedAt,
    note,
  }
}

// Bounded concurrency — 66 entries x 2 passes would otherwise open ~130 sockets.
const results: Array<ProbeEntry | null> = new Array(targets.length).fill(null)
let cursor = 0
let done = 0

async function worker(): Promise<void> {
  for (;;) {
    const index = cursor
    cursor += 1
    if (index >= targets.length) return
    const target = targets[index]
    const result = await probe(target)
    results[index] = result
    done += 1
    process.stdout.write(
      `  [${String(done).padStart(2)}/${targets.length}] ${target.id.padEnd(26)} ` +
        `${(result.protocol ?? 'unknown').padEnd(12)} ${result.sessionDependence.padEnd(16)} ${result.note}\n`,
    )
  }
}

console.log(`\nprobing ${targets.length} catalogue entries\n`)
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))

const cache: Record<string, ProbeEntry> = existsSync(PROBE_CACHE)
  ? JSON.parse(readFileSync(PROBE_CACHE, 'utf8'))
  : {}
for (let i = 0; i < targets.length; i += 1) {
  const result = results[i]
  if (result) cache[targets[i].id] = result
}
mkdirSync(resolve('.cache'), { recursive: true })
writeFileSync(PROBE_CACHE, JSON.stringify(cache, null, 2), 'utf8')

const entries = Object.values(cache)
const known = entries.filter(e => e.protocol).length
const unreachable = entries.filter(e => !e.reachable).map(e => e.url)
const modern = entries.filter(e => e.protocol === '2026-07-28').length

console.log(`\n${'-'.repeat(72)}`)
console.log(`probed ${entries.length}  |  protocol known ${known}  |  2026-07-28 ${modern}`)
if (unreachable.length) {
  console.log(`\nunreachable (${unreachable.length}) — these will fail the catalogue invariant:`)
  for (const url of unreachable) console.log(`  ${url}`)
}
console.log(`\nwrote ${PROBE_CACHE}`)
console.log(`next: pnpm exec tsx scripts/build-catalogue.ts\n`)
