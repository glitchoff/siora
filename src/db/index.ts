/**
 * Database client.
 *
 * The driver is chosen by runtime, because the two environments need genuinely
 * different transports:
 *
 * - **Workers (workerd)** — HTTP via Hyperdrive/Neon. A `pg.Pool` cannot be
 *   cached here: its TCP sockets are bound to the request that opened them, so
 *   a pooled connection carried into the next request is already dead and the
 *   query hangs until the runtime cancels it. HTTP has no such affinity, and
 *   Hyperdrive is what pools connections for us on this side.
 * - **Node** — `pg` over TCP, pooled normally.
 *
 * `pg` is imported lazily so it never reaches a Worker bundle.
 */
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres'
import { drizzle as drizzleNeonHttp } from 'drizzle-orm/neon-http'
import { getBindings, getDbUrl, getHttpDbUrl } from '#/lib/bindings'
import * as schema from './schema.ts'

/** True when running under workerd rather than Node. */
function isWorkersRuntime(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    typeof (globalThis as any).WebSocketPair !== 'undefined'
  )
}

type Db = ReturnType<typeof drizzleNodePg<typeof schema>> | ReturnType<typeof drizzleNeonHttp<typeof schema>>

// Node pools TCP sockets and benefits from reuse. Workers use HTTP, where a
// module-level client holds no sockets — caching it is safe and avoids a
// per-request allocation.
let cachedNodeDb: Db | null = null
let cachedWorkersDb: Db | null = null

export async function getDb(): Promise<Db> {
  const bindings = await getBindings()

  if (isWorkersRuntime()) {
    if (cachedWorkersDb) return cachedWorkersDb
    const { neon } = await import('@neondatabase/serverless')
    // HTTP endpoint, not the Hyperdrive TCP string — see getHttpDbUrl.
    cachedWorkersDb = drizzleNeonHttp(neon(getHttpDbUrl(bindings)), { schema })
    return cachedWorkersDb
  }

  if (cachedNodeDb) return cachedNodeDb
  const pg = (await import('pg')).default
  const pool = new pg.Pool({ connectionString: getDbUrl(bindings), max: 5 })
  cachedNodeDb = drizzleNodePg(pool, { schema })
  return cachedNodeDb
}

export type { Db }
export { schema }
