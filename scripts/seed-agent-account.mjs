/**
 * Seed a dedicated AGENT TEST ACCOUNT.
 *
 * Why this exists: verifying the notes editor needs a signed-in browser, and
 * every real account here is Google-only. Earlier attempts to work around that
 * wrote a password onto a real user's `account` row — never do that again.
 * Instead this script creates its own throwaway user, completely separate from
 * any human account.
 *
 *   agent@siora.test  (name: "Agent Test", emailVerified: true)
 *
 * It owns its own notes, so per-thread scoping is still exercised: the agent
 * account cannot see a human's notes and vice versa.
 *
 * Safe to re-run: everything is upserted by fixed ids.
 *
 *   node scripts/seed-agent-account.mjs
 */
import { config } from 'dotenv'
import { neon } from '@neondatabase/serverless'

config({ path: ['.env.local', '.env'] })
const sql = neon(process.env.DATABASE_URL ?? process.env.NEON_DB_URL)

export const AGENT_USER_ID = 'agenttestuser000000000000000000'
const AGENT_EMAIL = 'agent@siora.test'
const AGENT_NAME = 'Agent Test'

await sql.query(
  `INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
   VALUES ($1, $2, $3, true, now(), now())
   ON CONFLICT (id) DO UPDATE
     SET name = EXCLUDED.name, email_verified = true, updated_at = now()`,
  [AGENT_USER_ID, AGENT_NAME, AGENT_EMAIL],
)

// A credential row with no password. The account exists as an identity; it
// signs in through a minted session, not a password.
await sql.query(
  `INSERT INTO account (id, account_id, provider_id, user_id, created_at, updated_at)
   VALUES ($1, $2, 'credential', $3, now(), now())
   ON CONFLICT (id) DO NOTHING`,
  [`${AGENT_USER_ID}-cred`, AGENT_EMAIL, AGENT_USER_ID],
)

console.log('agent account ready:', AGENT_EMAIL, AGENT_USER_ID)

const notes = await sql.query(`SELECT id, title FROM notes WHERE user_id = $1`, [AGENT_USER_ID])
console.log('notes owned:', notes.length)
