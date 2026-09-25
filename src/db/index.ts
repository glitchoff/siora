import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { getBindings, getDbUrl } from '#/lib/bindings'
import * as schema from './schema.ts'

let cachedDb: any = null

export async function getDb() {
  if (cachedDb) return cachedDb
  const bindings = await getBindings()
  const url = getDbUrl(bindings)
  const pool = new pg.Pool({ connectionString: url, max: 5 })
  cachedDb = drizzle(pool, { schema })
  return cachedDb
}

export type Db = Awaited<ReturnType<typeof getDb>>
export { schema }
