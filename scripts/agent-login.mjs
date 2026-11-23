/**
 * AGENT LOGIN KEY — mint a long-lived, genuine better-auth session for the
 * agent test account and save it locally so agents can authenticate.
 *
 * Why this exists: every real account is Google-only, so an agent cannot sign
 * in. Earlier work wrote a password onto a real user's account row to work
 * around that — never again. This creates its own throwaway user
 * (agent@siora.test) and a signed session cookie for it.
 *
 * The cookie is signed with better-auth's own `makeSignature`, so it is the
 * same value a real sign-in would produce. No auth-config change, no password,
 * no mutation of any human account.
 *
 *   node scripts/agent-login.mjs          # mint (or reuse) and save the key
 *   node scripts/agent-login.mjs --new    # force a fresh session
 *
 * Writes .env.agent (gitignored, local only):
 *   AGENT_EMAIL, AGENT_USER_ID, AGENT_COOKIE
 */
import { config } from 'dotenv'
import { neon } from '@neondatabase/serverless'
import { randomUUID } from 'node:crypto'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { makeSignature } from 'better-auth/crypto'

config({ path: ['.env.local', '.env'] })

const USER_ID = 'agenttestuser000000000000000000'
const EMAIL = 'agent@siora.test'
const OUT = join(process.cwd(), '.env.agent')
const forceNew = process.argv.includes('--new')

const sql = neon(process.env.DATABASE_URL ?? process.env.NEON_DB_URL)

// Reuse an existing, unexpired session unless asked for a new one.
if (!forceNew && existsSync(OUT)) {
  const existing = readFileSync(OUT, 'utf8')
  const m = /^AGENT_COOKIE=(.+)$/m.exec(existing)
  if (m) {
    const [row] = await sql.query(
      `SELECT expires_at FROM session WHERE token = $1 AND expires_at > now()`,
      [m[1].split('=').pop().split('.')[0]],
    )
    if (row) {
      console.log('reusing saved key (.env.agent); pass --new to rotate')
      process.exit(0)
    }
  }
}

const secret = process.env.BETTER_AUTH_SECRET
if (!secret) {
  console.error('BETTER_AUTH_SECRET missing')
  process.exit(1)
}

const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '')
const expiresAt = new Date(Date.now() + 30 * 86_400_000) // 30 days

await sql.query(
  `INSERT INTO session (id, token, user_id, expires_at, created_at, updated_at, ip_address, user_agent)
   VALUES ($1, $2, $3, $4, now(), now(), '127.0.0.1', 'agent-login')`,
  [randomUUID(), token, USER_ID, expiresAt],
)

// better-auth signs the cookie value as `<token>.<signature>`.
const sig = await makeSignature(token, secret)
const cookie = `better-auth.session_token=${encodeURIComponent(`${token}.${sig}`)}`

writeFileSync(
  OUT,
  [
    '# Local agent login key — DO NOT COMMIT.',
    '# Minted by scripts/agent-login.mjs for the throwaway agent@siora.test user.',
    `AGENT_EMAIL=${EMAIL}`,
    `AGENT_USER_ID=${USER_ID}`,
    `AGENT_COOKIE=${cookie}`,
    `AGENT_COOKIE_EXPIRES=${expiresAt.toISOString()}`,
    '',
  ].join('\n'),
)

console.log('saved', OUT)
console.log('email:', EMAIL)
console.log('expires:', expiresAt.toISOString().slice(0, 10))
