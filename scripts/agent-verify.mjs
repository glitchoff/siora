/**
 * Verify the saved agent login key against the live app, through /api/me —
 * the exact `getSession(request.headers)` path the app uses.
 *
 *   node scripts/agent-verify.mjs [base]
 */
import { config } from 'dotenv'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

config({ path: ['.env.local', '.env'] })
const base = process.argv[2] ?? 'http://localhost:3000'

const file = readFileSync(join(process.cwd(), '.env.agent'), 'utf8')
const cookie = /^AGENT_COOKIE=(.+)$/m.exec(file)?.[1]
if (!cookie) {
  console.error('no AGENT_COOKIE in .env.agent — run: node scripts/agent-login.mjs')
  process.exit(1)
}

const me = await fetch(`${base}/api/me`, { headers: { cookie } })
const body = await me.json().catch(() => ({}))
const user = body?.user ?? {}
console.log('me ->', me.status, 'email=', user.email, 'anon=', user.anon ?? 'n/a')

if (user.anon || user.email !== 'agent@siora.test') {
  console.error('FAIL: key not accepted as the agent account')
  process.exit(1)
}

const notes = await fetch(`${base}/api/notes`, { headers: { cookie } })
const nb = await notes.json().catch(() => ({}))
const list = Array.isArray(nb) ? nb : (nb.notes ?? [])
console.log('notes ->', notes.status, 'count=', list.length)
for (const n of list) console.log('  ', n.id, '|', n.title)
console.log('OK: agent key works')
