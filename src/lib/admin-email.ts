/**
 * Admin email studio — SERVER ONLY.
 *
 * Everything the `/admin/email` page needs to turn a composer into a send:
 * recipient parsing, segment resolution against the user table, the HTML
 * wrapper, and the campaign sender that reports per-recipient failures.
 *
 * ── Why there is no history table ──
 *
 * Deliberately. A send already returns a full report (sent / failed + the
 * failing addresses), which the page renders inline. Persisting campaigns
 * would mean a schema migration for a log that the admin already gets back in
 * the response. If history is ever wanted, add it here — one table, one
 * insert per campaign — not in the route.
 *
 * ── Server-only ──
 *
 * This module reaches for the database and the email binding. It must never
 * be imported by a component; the route imports it dynamically after the
 * admin gate, exactly like `admin-queries.ts`.
 */
import { sql } from 'drizzle-orm'
import { sendEmailStrict } from '#/lib/email.ts'
import { buildEmailHtml, fillTokens } from '#/lib/email-html.ts'

/** Hard cap on one campaign. A Worker request cannot fan out unboundedly. */
export const MAX_RECIPIENTS = 500

/** How many sends are in flight at once. */
const CONCURRENCY = 8

export type Segment = 'all' | 'free' | 'pro' | 'recent'

export const SEGMENTS: { value: Segment; label: string; hint: string }[] = [
  { value: 'all', label: 'Everyone', hint: 'Every account on Siora.' },
  { value: 'free', label: 'Free', hint: 'No active Pro or Max subscription.' },
  { value: 'pro', label: 'Pro + Max', hint: 'Active paying subscribers.' },
  { value: 'recent', label: 'Joined this week', hint: 'Signed up in the last 7 days.' },
]

export interface Recipient {
  email: string
  name: string
}

export interface CampaignFailure {
  email: string
  error: string
}

export interface CampaignReport {
  total: number
  sent: number
  failed: number
  failures: CampaignFailure[]
  /** True when the segment was bigger than {@link MAX_RECIPIENTS}. */
  truncated: boolean
  /** The address the admin asked to be copied, if any. */
  copiedTo?: string
}

/** Loose but practical address check — enough to catch typos before sending. */
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/

/**
 * Split a pasted list of addresses into valid and invalid ones.
 *
 * Accepts commas, semicolons, whitespace and newlines as separators, and
 * dedupes case-insensitively (the first spelling wins).
 */
export function parseRecipients(input: string): { valid: string[]; invalid: string[] } {
  const valid: string[] = []
  const invalid: string[] = []
  const seen = new Set<string>()

  for (const raw of (input ?? '').split(/[,;\s]+/)) {
    const email = raw.trim()
    if (!email) continue
    if (!EMAIL_RE.test(email)) {
      invalid.push(email)
      continue
    }
    const key = email.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    valid.push(email)
  }

  return { valid, invalid }
}

/** Segment filter -> SQL predicate over the user + subscription tables. */
function segmentPredicate(segment: Segment) {
  const paid = sql`EXISTS (
    SELECT 1 FROM subscriptions s
     WHERE s.user_id = u.id AND s.status = 'active' AND s.plan IN ('pro', 'max')
  )`

  switch (segment) {
    case 'free':
      return sql`NOT ${paid}`
    case 'pro':
      return paid
    case 'recent':
      return sql`u.created_at > now() - interval '7 days'`
    case 'all':
    default:
      return sql`true`
  }
}

async function db() {
  // Same client the other admin queries use (`../db/index.ts` → `src/db`).
  // NOT `#/lib/db` — that directory holds the per-table helper modules and
  // has no `getDb`.
  const { getDb } = await import('../db/index.ts')
  return getDb()
}

/** `db.execute` shape differs per driver — normalise it. */
function rowsOf<T>(result: unknown): T[] {
  const r = result as { rows?: T[] } | T[]
  return Array.isArray(r) ? r : (r.rows ?? [])
}

/**
 * The users a segment resolves to.
 *
 * `EXISTS` is used instead of a join so a user with several subscription
 * rows (renewals, cancelled-then-restarted) is not duplicated in the list.
 */
export async function resolveSegment(
  segment: Segment,
  limit: number = MAX_RECIPIENTS,
): Promise<Recipient[]> {
  const d = await db()
  const result = await d.execute(sql`
    SELECT u.id, u.name, u.email
    FROM "user" u
    WHERE ${segmentPredicate(segment)}
    ORDER BY u.created_at DESC
    LIMIT ${limit}
  `)

  return rowsOf<Record<string, unknown>>(result)
    .map((row) => ({
      email: String(row.email ?? ''),
      name: String(row.name ?? ''),
    }))
    .filter((r) => Boolean(r.email))
}

/** How many users each segment holds — one round trip for all four. */
export async function segmentCounts(): Promise<Record<Segment, number>> {
  const d = await db()
  const result = await d.execute(sql`
    SELECT
      (SELECT count(*)::int FROM "user") AS all,
      (SELECT count(*)::int FROM "user" u WHERE NOT EXISTS (
          SELECT 1 FROM subscriptions s
           WHERE s.user_id = u.id AND s.status = 'active' AND s.plan IN ('pro','max')
      )) AS free,
      (SELECT count(*)::int FROM "user" u WHERE EXISTS (
          SELECT 1 FROM subscriptions s
           WHERE s.user_id = u.id AND s.status = 'active' AND s.plan IN ('pro','max')
      )) AS pro,
      (SELECT count(*)::int FROM "user" WHERE created_at > now() - interval '7 days') AS recent
  `)

  const row = rowsOf<Record<string, unknown>>(result)[0] ?? {}
  return {
    all: Number(row.all ?? 0),
    free: Number(row.free ?? 0),
    pro: Number(row.pro ?? 0),
    recent: Number(row.recent ?? 0),
  }
}

/**
 * Send one message to many recipients, one request per recipient.
 *
 * Per-recipient sends (rather than one multi-`to` send) are what make
 * `{{name}}` resolve per person and let the report name who failed. The
 * concurrency cap keeps a 500-recipient campaign from opening 500 sockets
 * at once.
 */
export async function sendCampaign(params: {
  recipients: Recipient[]
  subject: string
  body: string
  /** An extra address that receives a copy (usually the admin). */
  copyTo?: string | null
  copyName?: string | null
}): Promise<CampaignReport> {
  const { recipients, subject, body, copyTo, copyName } = params

  const failures: CampaignFailure[] = []
  let sent = 0
  let cursor = 0

  const deliver = async (recipient: Recipient) => {
    try {
      const text = fillTokens(body, recipient)
      await sendEmailStrict({
        to: recipient.email,
        subject,
        html: buildEmailHtml(subject, text),
        text,
      })
      sent += 1
    } catch (err) {
      failures.push({
        email: recipient.email,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, recipients.length) }, async () => {
    while (cursor < recipients.length) {
      const index = cursor
      cursor += 1
      await deliver(recipients[index])
    }
  })

  await Promise.all(workers)

  // The copy goes last so the admin's inbox shows up even if the campaign
  // blew up — the point of the copy is "did this land?".
  if (copyTo) {
    const copyRecipient: Recipient = { email: copyTo, name: copyName ?? '' }
    try {
      const text = fillTokens(body, copyRecipient)
      await sendEmailStrict({
        to: copyTo,
        subject: `[copy] ${subject}`,
        html: buildEmailHtml(subject, text),
        text,
      })
    } catch (err) {
      failures.push({
        email: copyTo,
        error: `copy failed: ${err instanceof Error ? err.message : String(err)}`,
      })
    }
  }

  return {
    total: recipients.length,
    sent,
    failed: failures.length,
    failures,
    truncated: false,
    copiedTo: copyTo ?? undefined,
  }
}
