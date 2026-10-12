/**
 * One-off migration: bring siora-chat billing data into siora-ai.
 *
 * WHY: siora-ai's billing portal reads the Dodo `customer_id` from its own
 * `subscriptions`/`dodosubscription` tables. That row had `provider_customer_id =
 * null` for the Pro user, so the portal returned "No billing customer found".
 *
 * This migrates, keyed by EMAIL (unique on the `user` table in both DBs):
 *   1. every `dodosubscription` row  (source of truth — siora-chat's normalized
 *      `subscriptions` table is empty)
 *   2. every `user_credits` balance  (bring over all users' credit data)
 *   3. fixes the destination `subscriptions` row so the portal works:
 *      plan forced to 'pro', provider_customer_id + provider_subscription_id set
 *      to the real Dodo values, and user_credits.balance = 1000.
 *
 * SOURCE: siora-chat (Supabase)  DATABASE_URL from siora-chat/.env.local
 * DEST:   siora-ai    (Neon)     NEON_DB_URL from siora-ai/.env.local
 *
 * USAGE:
 *   node scripts/migrate-dodo-subs.mjs [--dry-run]
 *
 * SAFE TO RE-RUN: all writes are idempotent upserts keyed on natural ids
 * (user_id / dodosubscription.id / payment id).
 */
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')                       // siora-ai
const CHAT_ROOT = resolve(__dirname, '../..', 'siora-chat') // siora-chat (sibling)

const DRY_RUN = process.argv.includes('--dry-run')
const MONTHLY_CREDITS = 1000

/** Load a key from a .env* file (first matching line wins). */
function envFromFile(p, key) {
  try {
    const text = readFileSync(p, 'utf8')
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim()
      if (!line || line.startsWith('#')) continue
      const eq = line.indexOf('=')
      if (eq < 0) continue
      const k = line.slice(0, eq).trim()
      let v = line.slice(eq + 1).trim()
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
      if (k === key) return v
    }
  } catch { /* ignore */ }
  return null
}

async function main() {
  const destUrl =
    process.env.NEON_DB_URL ||
    envFromFile(resolve(ROOT, '.env.local'), 'NEON_DB_URL') ||
    envFromFile(resolve(ROOT, '.env.prod'), 'NEON_DB_URL')
  const srcUrl =
    process.env.DATABASE_URL ||
    envFromFile(resolve(CHAT_ROOT, '.env.local'), 'DATABASE_URL') ||
    envFromFile(resolve(CHAT_ROOT, '.env.prod'), 'DATABASE_URL')

  if (!destUrl) throw new Error('Destination (siora-ai) DB URL not found (NEON_DB_URL).')
  if (!srcUrl) throw new Error('Source (siora-chat) DB URL not found (DATABASE_URL).')

  const src = new pg.Client({ connectionString: srcUrl, ssl: { rejectUnauthorized: false } })
  const dest = new pg.Client({ connectionString: destUrl, ssl: { rejectUnauthorized: false } })
  try {
    await src.connect()
    await dest.connect()
  } catch (err) {
    console.error('Connection failed:', err.message)
    process.exit(1)
  }

  // ---- helpers to chunk an IN(...) query ----
  async function fetchUsersByEmails(emails) {
    const out = []
    for (let i = 0; i < emails.length; i += 200) {
      const chunk = emails.slice(i, i + 200)
      const ph = chunk.map((_, idx) => `$${idx + 1}`).join(',')
      const res = await dest.query(`SELECT id, email FROM "user" WHERE email IN (${ph})`, chunk)
      out.push(...res.rows)
    }
    return out
  }

  // ================= 1. SOURCE DATA =================
  const srcDodo = await src.query(`SELECT * FROM dodosubscription`)
  const srcCredits = await src.query(`SELECT user_id, balance FROM user_credits`)

  // Map source user_id -> email (needed for both dodo subs and credits).
  const srcUserRows = await src.query(`SELECT id, email FROM "user"`)
  const srcIdToEmail = new Map(srcUserRows.rows.map((r) => [r.id, r.email]))

  // ================= 2. DESTINATION USER MAP (by email) =================
  const neededEmails = new Set()
  for (const r of srcDodo.rows) {
    const email = srcIdToEmail.get(r.user_id)
    if (email) neededEmails.add(email)
  }
  for (const r of srcCredits.rows) {
    const email = srcIdToEmail.get(r.user_id)
    if (email) neededEmails.add(email)
  }
  const destUsers = await fetchUsersByEmails([...neededEmails])
  const emailToDestId = new Map(destUsers.map((u) => [u.email, u.id]))
  console.log(`Destination: ${destUsers.length} of ${neededEmails.size} source emails matched.`)

  // ================= 3. MIGRATE dodosubscription rows =================
  console.log(`\n[dodosubscription] ${srcDodo.rowCount} source rows.`)
  let subMigrated = 0
  for (const r of srcDodo.rows) {
    const email = srcIdToEmail.get(r.user_id)
    const destUserId = email ? emailToDestId.get(email) : undefined
    if (!destUserId) {
      console.log(`  SKIP sub ${r.id}: no siora-ai user for ${email ?? r.user_id}`)
      continue
    }
    const now = new Date().toISOString()
    console.log(`  MIGRATE sub ${r.id} -> user ${email} (plan=${r.metadata?.plan ?? '?'}, status=${r.status})`)

    if (DRY_RUN) { subMigrated++; continue }

    await dest.query(
      `INSERT INTO dodosubscription (
         id, created_at, updated_at, status, product_id, customer_id,
         currency, amount, interval, interval_count, trial_period_days,
         current_period_start, current_period_end, cancelled_at,
         cancel_at_period_end, ended_at, discount_id, customer, metadata,
         product_cart, user_id
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21
       )
       ON CONFLICT (id) DO UPDATE SET
         updated_at = EXCLUDED.updated_at,
         status = EXCLUDED.status,
         current_period_start = EXCLUDED.current_period_start,
         current_period_end = EXCLUDED.current_period_end,
         cancel_at_period_end = EXCLUDED.cancel_at_period_end,
         user_id = EXCLUDED.user_id`,
      [
        r.id, r.created_at, now, r.status, r.product_id, r.customer_id,
        r.currency, r.amount, r.interval, r.interval_count, r.trial_period_days,
        r.current_period_start, r.current_period_end, r.cancelled_at,
        r.cancel_at_period_end, r.ended_at, r.discount_id, r.customer,
        r.metadata, r.product_cart, destUserId,
      ],
    )
    subMigrated++
  }

  // ================= 4. FIX subscription plan (pro) + real Dodo ids =================
  // The active Pro subscription (by product id / metadata.plan) determines the
  // destination `subscriptions` row's provider_customer_id + subscription_id.
  console.log('\n[subscriptions] setting plan=pro + real Dodo customer/sub ids.')
  // prefer the source row whose metadata.plan === 'pro'; else the newest.
  const proSub = srcDodo.rows
    .filter((r) => r.metadata?.plan === 'pro' || r.metadata?.plan === 'max')
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))[0]

  if (proSub) {
    const email = srcIdToEmail.get(proSub.user_id)
    const destUserId = email ? emailToDestId.get(email) : undefined
    if (destUserId) {
      const customerId = proSub.customer_id
      const subscriptionId = proSub.id
      const planId = proSub.product_id
      const periodEnd = proSub.current_period_end
        ? new Date(proSub.current_period_end).toISOString()
        : null
      const now = new Date().toISOString()
      console.log(`  PLAN pro -> user ${email} cust=${customerId} sub=${subscriptionId}`)

      if (!DRY_RUN) {
        await dest.query(
          `INSERT INTO subscriptions (
             user_id, plan, status, provider, provider_customer_id,
             provider_subscription_id, provider_plan_id, current_period_end,
             cancel_at_period_end, billing_cycle, currency, updated_at
           ) VALUES ($1,'pro','active','dodo',$2,$3,$4,$5,$6,'monthly','USD',$7)
           ON CONFLICT (user_id) DO UPDATE SET
             plan = 'pro',
             status = 'active',
             provider = 'dodo',
             provider_customer_id = EXCLUDED.provider_customer_id,
             provider_subscription_id = EXCLUDED.provider_subscription_id,
             provider_plan_id = EXCLUDED.provider_plan_id,
             current_period_end = EXCLUDED.current_period_end,
             cancel_at_period_end = EXCLUDED.cancel_at_period_end,
             updated_at = EXCLUDED.updated_at`,
          [destUserId, customerId, subscriptionId, planId, periodEnd, proSub.cancel_at_period_end ?? false, now],
        )
      }
    }
  }

  // ================= 5. user_credits: set 1000 for migrated pro users =================
  // + bring over all source credit balances for matched users.
  console.log('\n[user_credits] setting balances.')
  let creditMigrated = 0
  // (a) The migrated pro user -> 1000.
  if (proSub) {
    const email = srcIdToEmail.get(proSub.user_id)
    const destUserId = email ? emailToDestId.get(email) : undefined
    if (destUserId) {
      console.log(`  SET ${email} balance = 1000`)
      if (!DRY_RUN) {
        await dest.query(
          `INSERT INTO user_credits (user_id, balance, updated_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET balance = EXCLUDED.balance, updated_at = EXCLUDED.updated_at`,
          [destUserId, String(MONTHLY_CREDITS), new Date().toISOString()],
        )
      }
      creditMigrated++
    }
  }
  // (b) All other source credits (their real balances).
  for (const r of srcCredits.rows) {
    const email = srcIdToEmail.get(r.user_id)
    const destUserId = email ? emailToDestId.get(email) : undefined
    if (!destUserId) continue
    // skip the pro user (already set to 1000 above)
    if (proSub && r.user_id === proSub.user_id) continue
    console.log(`  SET ${email} balance = ${r.balance}`)
    if (!DRY_RUN) {
      await dest.query(
        `INSERT INTO user_credits (user_id, balance, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO UPDATE SET balance = EXCLUDED.balance, updated_at = EXCLUDED.updated_at`,
        [destUserId, String(r.balance), new Date().toISOString()],
      )
    }
    creditMigrated++
  }

  console.log(`\nDone. dodosubscription migrated: ${subMigrated}${DRY_RUN ? ' (dry-run)' : ''}, credits set: ${creditMigrated}.`)
  await src.end()
  await dest.end()
}

main().catch((err) => {
  console.error('Fatal:', err)
  process.exit(1)
})