import { drizzle } from 'drizzle-orm/node-postgres'
import { getBindings, getDbUrl } from '#/lib/bindings'
import * as schema from './schema.ts'

let cachedDb: ReturnType<typeof drizzle<typeof schema>> | null = null

export async function getDb() {
  if (cachedDb) return cachedDb
  const bindings = await getBindings()
  cachedDb = drizzle(getDbUrl(bindings), { schema })
  return cachedDb
}

export type Db = Awaited<ReturnType<typeof getDb>>
export { schema }
