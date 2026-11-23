/**
 * Give the agent account one thread, so the chat surface (and its title menu)
 * has something to render. Idempotent.
 */
import { config } from 'dotenv'
import { neon } from '@neondatabase/serverless'
import { randomUUID } from 'node:crypto'

config({ path: ['.env.local', '.env'] })
const sql = neon(process.env.DATABASE_URL ?? process.env.NEON_DB_URL)

const USER_ID = 'agenttestuser000000000000000000'
const TITLE = 'Agent verification chat'

const [existing] = await sql.query(
  `SELECT id FROM threads WHERE user_id = $1 AND title = $2 LIMIT 1`,
  [USER_ID, TITLE],
)

let id = existing?.id
if (!id) {
  id = randomUUID()
  await sql.query(
    `INSERT INTO threads (id, user_id, title, created_at, updated_at)
     VALUES ($1, $2, $3, now(), now())`,
    [id, USER_ID, TITLE],
  )
}

console.log('THREAD', id)
