/**
 * Admin DB queries — SERVER ONLY.
 *
 * Reached only from `server: { handlers }` routes under `src/routes/api/admin/`,
 * all of which call `requireAdmin(request.headers)` before importing this module.
 * Nothing here may be imported by a component: `db` reaches the database and has
 * no business in the client bundle.
 *
 * NOTE the filename: this lives beside `admin.ts` rather than inside an `admin/`
 * directory. `src/lib/admin.ts` and `src/lib/admin/` cannot coexist — Vite's
 * resolver cannot disambiguate the `#/lib/admin` specifier and fails the build.
 * Flat names (`admin.ts`, `admin-server.ts`, `admin-queries.ts`) keep it working.
 */
import { sql } from 'drizzle-orm'

async function db() {
  const { getDb } = await import('../db/index.ts')
  return getDb()
}

/**
 * `db.execute` returns a different shape per driver: the Neon HTTP driver gives
 * `{ rows }`, node-postgres gives the array directly. Normalise so the routes are
 * driver-agnostic.
 */
function rowsOf<T>(result: unknown): T[] {
  const r = result as { rows?: T[] } | T[]
  return Array.isArray(r) ? r : (r.rows ?? [])
}

/** Coerce a driver-returned timestamp (Date or string) to an ISO string. */
function toIso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') return value
  return null
}

// ============================================================
// USAGE PATTERNS
// ============================================================

export interface LastActivityBucket {
  /** `never`, `today`, `1-7d`, `7-30d`, `30d+` */
  bucket: string
  users: number
}

export interface UsagePatterns {
  /** Users grouped by how recently they sent their last message. */
  lastActivity: LastActivityBucket[]
  /** Users who signed up but never sent a message. */
  neverActivated: number
  /** Total signed-up users, for the denominators on the client. */
  totalUsers: number
  /** Median and mean messages per user who has at least one. */
  messagesPerUser: { median: number; mean: number; p90: number }
  /** Messages per thread, bucketed by depth. */
  threadDepth: { bucket: string; threads: number }[]
  /** Messages by UTC hour of day (0-23). */
  hourOfDay: { hour: number; messages: number }[]
  /** Which models people actually pick. */
  modelMix: { model: string; category: string; requests: number; tokens: number }[]
}

/**
 * Behavioural aggregates for the admin Usage tab.
 *
 * ONE round trip. Everything below is a CTE feeding a single result row, because
 * the Neon HTTP driver pays a full network hop per `execute` — five queries
 * meant five latencies for what is one screen.
 *
 * `messages` has no index on `created_at` alone (only `(thread_id, created_at)`),
 * so the per-user and per-thread rollups drive off `threads` and join messages
 * by `thread_id`, which uses the existing index. Counting user messages only
 * (`role = 'user'`) keeps the numbers about what the *user* did.
 *
 * `days` bounds the time-series parts (hour of day, model mix). Last-activity
 * and thread-depth are deliberately unbounded: "when did this user last show
 * up" is only useful as an all-time fact.
 */
export async function queryUsagePatterns(days = 30): Promise<UsagePatterns> {
  const d = await db()
  const window = Math.min(Math.max(Number(days) || 30, 1), 365)

  const result = await d.execute(sql`
    WITH per_thread AS (
      SELECT t.id, t.user_id, count(m.id)::int AS c
      FROM threads t
      LEFT JOIN messages m
        ON m.thread_id = t.id AND m.role = 'user'
      GROUP BY t.id, t.user_id
    ),
    per_user AS (
      SELECT u.id,
             coalesce(sum(pt.c), 0)::int        AS messages,
             count(pt.id)::int                  AS threads
      FROM "user" u
      LEFT JOIN per_thread pt ON pt.user_id = u.id
      GROUP BY u.id
    ),
    last_seen AS (
      SELECT t.user_id, max(m.created_at) AS last_message_at
      FROM threads t
      JOIN messages m
        ON m.thread_id = t.id AND m.role = 'user'
      GROUP BY t.user_id
    ),
    activity AS (
      SELECT
        CASE
          WHEN ls.last_message_at IS NULL                    THEN 'never'
          WHEN ls.last_message_at > now() - interval '1 day' THEN 'today'
          WHEN ls.last_message_at > now() - interval '7 days' THEN '1-7d'
          WHEN ls.last_message_at > now() - interval '30 days' THEN '7-30d'
          ELSE '30d+'
        END AS bucket,
        count(*)::int AS users
      FROM "user" u
      LEFT JOIN last_seen ls ON ls.user_id = u.id
      GROUP BY 1
    ),
    depth AS (
      SELECT
        CASE
          WHEN c <= 1  THEN '1'
          WHEN c <= 3  THEN '2-3'
          WHEN c <= 10 THEN '4-10'
          WHEN c <= 30 THEN '11-30'
          ELSE '30+'
        END AS bucket,
        count(*)::int AS threads
      FROM per_thread
      -- Threads with no user message at all are empty shells (created, never
      -- used). Counting them as depth '1' would overstate one-shot usage.
      WHERE c > 0
      GROUP BY 1
    ),
    stats AS (
      SELECT
        percentile_cont(0.5) WITHIN GROUP (ORDER BY messages) AS median,
        avg(messages)                                         AS mean,
        percentile_cont(0.9) WITHIN GROUP (ORDER BY messages) AS p90
      FROM per_user
      WHERE messages > 0
    ),
    hours AS (
      SELECT extract(hour FROM created_at)::int AS hour,
             count(*)::int AS messages
      FROM messages
      WHERE created_at > now() - (${window} * interval '1 day')
      GROUP BY 1
    ),
    models AS (
      SELECT model_id AS model,
             category,
             count(*)::int          AS requests,
             coalesce(sum(tokens), 0)::bigint AS tokens
      FROM token_usage
      WHERE created_at > now() - (${window} * interval '1 day')
      GROUP BY 1, 2
      ORDER BY requests DESC
      LIMIT 20
    )
    SELECT
      (SELECT coalesce(json_agg(activity), '[]'::json)  FROM activity)  AS activity,
      (SELECT coalesce(json_agg(depth), '[]'::json)     FROM depth)     AS depth,
      (SELECT coalesce(json_agg(hours ORDER BY hour), '[]'::json) FROM hours) AS hours,
      (SELECT coalesce(json_agg(models), '[]'::json)    FROM models)    AS models,
      (SELECT median FROM stats) AS median,
      (SELECT mean   FROM stats) AS mean,
      (SELECT p90    FROM stats) AS p90
  `)

  const row = rowsOf<Record<string, unknown>>(result)[0] ?? {}
  const asArray = (v: unknown): Record<string, unknown>[] =>
    Array.isArray(v) ? (v as Record<string, unknown>[]) : []

  const lastActivity = asArray(row.activity).map((r) => ({
    bucket: String(r.bucket),
    users: Number(r.users ?? 0),
  }))

  const totalUsers = lastActivity.reduce((sum, b) => sum + b.users, 0)
  const neverActivated = lastActivity.find((b) => b.bucket === 'never')?.users ?? 0

  // Hours with no messages are absent from the GROUP BY; the client needs all
  // 24 so the chart has a continuous x-axis.
  const hourMap = new Map(
    asArray(row.hours).map((r) => [Number(r.hour), Number(r.messages ?? 0)]),
  )
  const hourOfDay = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    messages: hourMap.get(hour) ?? 0,
  }))

  return {
    lastActivity,
    neverActivated,
    totalUsers,
    messagesPerUser: {
      median: Number(row.median ?? 0),
      mean: Number(row.mean ?? 0),
      p90: Number(row.p90 ?? 0),
    },
    threadDepth: asArray(row.depth).map((r) => ({
      bucket: String(r.bucket),
      threads: Number(r.threads ?? 0),
    })),
    hourOfDay,
    modelMix: asArray(row.models).map((r) => ({
      model: String(r.model),
      category: String(r.category),
      requests: Number(r.requests ?? 0),
      tokens: Number(r.tokens ?? 0),
    })),
  }
}

export interface AdminStats {
  total_users: number
  new_users_7d: number
  new_users_30d: number
  active_subs: number
  pro_subs: number
  max_subs: number
  paid_orders: number
  revenue: number
  credits_outstanding: number
  total_threads: number
  total_messages: number
  messages_7d: number
}

export interface AdminUser {
  id: string
  name: string
  email: string
  created_at: string | null
  credits: number
  plan: string | null
  status: string | null
  current_period_end: string | null
  thread_count: number
  message_count: number
}

export interface AdminSubscription {
  user_id: string
  name: string
  email: string
  plan: string
  status: string
  provider: string | null
  provider_customer_id: string | null
  provider_subscription_id: string | null
  current_period_start: string | null
  current_period_end: string | null
  cancel_at_period_end: boolean
  created_at: string | null
}

export interface AdminConversation {
  thread_id: string
  user_id: string
  name: string
  email: string
  title: string | null
  message_count: number
  created_at: string | null
  updated_at: string | null
}

export interface AdminUserUsage {
  user_id: string
  name: string
  email: string
  threads: number
  messages: number
  last_active: string | null
  signed_up: string | null
  /** Distinct `threads.metadata.modeId` values this user has used. */
  modes: string[]
}

/**
 * Rows per streamed chunk. Small enough that the first paint arrives quickly,
 * large enough that a 500-row table is only a handful of round trips. This is
 * the knob behind streaming: the client renders each chunk as it lands instead of
 * waiting for one large JSON array.
 */
export const CHUNK_SIZE = 100

/** Hard cap on rows per stream, so a table can't grow without bound. */
export const MAX_ROWS = 500

export interface AdminTrendPoint {
  /** ISO date (YYYY-MM-DD) for the bucket. */
  day: string
  signups: number
  messages: number
  revenue: number
}

/**
 * Daily activity for the last `days` days: new signups, messages sent, and
 * revenue collected.
 *
 * Three separate time series in ONE query rather than three round trips — the
 * charts must line up on a shared date axis, and filling gaps correctly is far
 * easier when the database does it:
 *
 *  - `generate_series` produces every day in the window, including days with no
 *    activity. Without it a day with zero rows is simply absent, and a chart
 *    would silently connect across the gap as if it were continuous.
 *  - each LEFT JOIN counts on that day's bucket, so a day with no users still
 *    appears with 0.
 *
 * The date is truncated to `date` (not `timestamptz`) so buckets are calendar
 * days, and everything is computed in UTC to match how the buckets are grouped.
 */
export async function queryTrends(days = 30): Promise<AdminTrendPoint[]> {
  const d = await db()
  // Clamp the window: it is interpolated into the query and a huge range would
  // return a very wide result for no benefit.
  const window = Math.min(Math.max(Number(days) || 30, 1), 365)

  const result = await d.execute(sql`
    SELECT
      to_char(d.day, 'YYYY-MM-DD') AS day,
      coalesce(u.signups, 0)::int  AS signups,
      coalesce(m.messages, 0)::int AS messages,
      coalesce(o.revenue, 0)::numeric AS revenue
    FROM generate_series(
      (now() AT TIME ZONE 'UTC')::date - (${window} - 1) * interval '1 day',
      (now() AT TIME ZONE 'UTC')::date,
      interval '1 day'
    ) AS d(day)
    LEFT JOIN (
      SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS signups
      FROM "user"
      WHERE created_at > now() - (${window} * interval '1 day')
      GROUP BY 1
    ) u ON u.day = d.day
    LEFT JOIN (
      SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS messages
      FROM messages
      WHERE created_at > now() - (${window} * interval '1 day')
      GROUP BY 1
    ) m ON m.day = d.day
    LEFT JOIN (
      SELECT (created_at AT TIME ZONE 'UTC')::date AS day,
             sum(amount)::numeric / 100 AS revenue
      FROM orders
      WHERE status = 'paid' AND created_at > now() - (${window} * interval '1 day')
      GROUP BY 1
    ) o ON o.day = d.day
    ORDER BY d.day ASC
  `)

  return rowsOf<Record<string, unknown>>(result).map((row) => ({
    day: String(row.day),
    signups: Number(row.signups ?? 0),
    messages: Number(row.messages ?? 0),
    revenue: Number(row.revenue ?? 0),
  }))
}

/** Cap the search string before it reaches a LIKE pattern. */
export function clampSearch(raw: string | null | undefined): string {
  return (raw ?? '').slice(0, 200).trim()
}

/**
 * Build an NDJSON response emitting `{type:'chunk', rows}` per page and a final
 * `{type:'done', total}`.
 *
 * Rows are pulled page by page rather than fetched whole: one 500-row read would
 * hold the entire result before the client saw anything, which is exactly what
 * streaming is meant to avoid.
 *
 * Errors AFTER the response has begun can't change the status code, so they
 * travel as a `{type:'error'}` frame that the client renders in place. That is
 * why the handler authenticates BEFORE calling this — an auth failure still gets
 * a real 401/403 status.
 */
export function ndjsonStream<T>(
  fetchPage: (offset: number) => Promise<T[]>,
  limit: number,
): Response {
  const encoder = new TextEncoder()
  let offset = 0
  let seen = 0

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const rows = await fetchPage(offset)

        if (rows.length > 0) {
          offset += rows.length
          seen += rows.length
          controller.enqueue(
            encoder.encode(
              `${JSON.stringify({ type: 'chunk', rows })}\n`,
            ),
          )
        }

        // Close on a short page (exhausted) or the cap — either way, no extra
        // round trip to discover there is nothing left.
        if (rows.length === 0 || rows.length < limit || seen >= limit) {
          controller.enqueue(
            encoder.encode(`${JSON.stringify({ type: 'done', total: seen })}\n`),
          )
          controller.close()
        }
      } catch (err) {
        console.error('[admin stream]', err)
        controller.enqueue(
          encoder.encode(
            `${JSON.stringify({ type: 'error', error: 'Stream failed' })}\n`,
          ),
        )
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      // Tell any intermediary not to buffer the whole body before forwarding.
      'X-Accel-Buffering': 'no',
    },
  })
}

/**
 * Platform-wide counters as one row of scalar subqueries — a single round trip
 * and a consistent snapshot, versus counting each table in its own request.
 */
export async function queryStats(): Promise<AdminStats> {
  const d = await db()
  // `user` is a reserved word in Postgres, hence the quoting.
  const result = await d.execute(sql`
    SELECT
      (SELECT count(*)::int FROM "user")                                            AS total_users,
      (SELECT count(*)::int FROM "user" WHERE created_at > now() - interval '7 days')  AS new_users_7d,
      (SELECT count(*)::int FROM "user" WHERE created_at > now() - interval '30 days') AS new_users_30d,
      (SELECT count(*)::int FROM subscriptions WHERE status = 'active')              AS active_subs,
      (SELECT count(*)::int FROM subscriptions WHERE plan = 'pro' AND status = 'active') AS pro_subs,
      (SELECT count(*)::int FROM subscriptions WHERE plan = 'max' AND status = 'active') AS max_subs,
      (SELECT count(*)::int FROM orders WHERE status = 'paid')                        AS paid_orders,
      -- orders.amount is integer minor units; /100 gives a human figure.
      (SELECT coalesce(sum(amount), 0)::numeric / 100 FROM orders WHERE status = 'paid') AS revenue,
      (SELECT coalesce(sum(balance), 0)::numeric FROM user_credits)                 AS credits_outstanding,
      (SELECT count(*)::int FROM threads)                                           AS total_threads,
      (SELECT count(*)::int FROM messages)                                          AS total_messages,
      (SELECT count(*)::int FROM messages WHERE created_at > now() - interval '7 days') AS messages_7d
  `)

  const row = rowsOf<Record<string, unknown>>(result)[0] ?? {}
  // numeric columns arrive as strings over the wire; coerce so the client can
  // call .toLocaleString() directly.
  return {
    total_users: Number(row.total_users ?? 0),
    new_users_7d: Number(row.new_users_7d ?? 0),
    new_users_30d: Number(row.new_users_30d ?? 0),
    active_subs: Number(row.active_subs ?? 0),
    pro_subs: Number(row.pro_subs ?? 0),
    max_subs: Number(row.max_subs ?? 0),
    paid_orders: Number(row.paid_orders ?? 0),
    revenue: Number(row.revenue ?? 0),
    credits_outstanding: Number(row.credits_outstanding ?? 0),
    total_threads: Number(row.total_threads ?? 0),
    total_messages: Number(row.total_messages ?? 0),
    messages_7d: Number(row.messages_7d ?? 0),
  }
}

/**
 * Users joined to credits and subscription, with per-user thread/message counts.
 *
 * Those counts are correlated subqueries rather than a GROUP BY: a LEFT JOIN +
 * aggregate would multiply rows per user and force the outer query to undo it.
 * Correlated subqueries keep this one row per user.
 */
export async function queryUsers(
  search?: string,
  offset = 0,
  limit = CHUNK_SIZE,
): Promise<AdminUser[]> {
  const d = await db()
  const q = clampSearch(search)
  const pattern = `%${q}%`
  // A wildcards-only pattern ('%%%') matches everything, turning the ILIKE into a
  // full scan — treat it as "no filter" instead.
  const hasSearch = q.replace(/[%_]/g, '').length > 0

  const result = await d.execute(sql`
    SELECT
      u.id,
      u.name,
      u.email,
      u.created_at,
      coalesce(c.balance, 0)::numeric      AS credits,
      s.plan,
      s.status,
      s.current_period_end,
      (SELECT count(*)::int FROM threads t WHERE t.user_id = u.id)  AS thread_count,
      (SELECT count(*)::int FROM messages m
         JOIN threads t ON t.id = m.thread_id WHERE t.user_id = u.id) AS message_count
    FROM "user" u
    LEFT JOIN user_credits c ON c.user_id = u.id
    LEFT JOIN subscriptions s ON s.user_id = u.id
    WHERE ${hasSearch ? sql`(u.email ILIKE ${pattern} OR u.name ILIKE ${pattern})` : sql`true`}
    ORDER BY u.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  return rowsOf<Record<string, unknown>>(result).map((row) => ({
    id: String(row.id),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    created_at: toIso(row.created_at),
    credits: Number(row.credits ?? 0),
    plan: (row.plan as string | null) ?? null,
    status: (row.status as string | null) ?? null,
    current_period_end: toIso(row.current_period_end),
    thread_count: Number(row.thread_count ?? 0),
    message_count: Number(row.message_count ?? 0),
  }))
}

/**
 * Every subscription row joined to its owner. Includes cancelled and expired —
 * "who churned and when" is most of what an admin looks for.
 */
export async function querySubscriptions(
  offset = 0,
  limit = CHUNK_SIZE,
): Promise<AdminSubscription[]> {
  const d = await db()
  const result = await d.execute(sql`
    SELECT
      s.user_id, u.name, u.email, s.plan, s.status, s.provider,
      s.provider_customer_id, s.provider_subscription_id,
      s.current_period_start, s.current_period_end,
      s.cancel_at_period_end, s.created_at
    FROM subscriptions s
    JOIN "user" u ON u.id = s.user_id
    ORDER BY s.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  return rowsOf<Record<string, unknown>>(result).map((row) => ({
    user_id: String(row.user_id),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    plan: String(row.plan ?? 'free'),
    status: String(row.status ?? 'unknown'),
    provider: (row.provider as string | null) ?? null,
    provider_customer_id: (row.provider_customer_id as string | null) ?? null,
    provider_subscription_id: (row.provider_subscription_id as string | null) ?? null,
    current_period_start: toIso(row.current_period_start),
    current_period_end: toIso(row.current_period_end),
    cancel_at_period_end: Boolean(row.cancel_at_period_end),
    created_at: toIso(row.created_at),
  }))
}

/**
 * Threads with message counts. Metadata ONLY — message bodies are deliberately
 * never selected, so transcripts can't reach an admin surface even by accident.
 */
export async function queryConversations(
  offset = 0,
  limit = CHUNK_SIZE,
  userId?: string,
): Promise<AdminConversation[]> {
  const d = await db()
  // Filtering in SQL, not on the client: the stream caps at MAX_ROWS, so a
  // client-side filter would silently search only the first page of threads.
  const filter = userId ? sql`WHERE t.user_id = ${userId}` : sql``

  const result = await d.execute(sql`
    SELECT
      t.id AS thread_id, t.user_id, u.name, u.email, t.title,
      t.created_at, t.updated_at,
      (SELECT count(*)::int FROM messages m WHERE m.thread_id = t.id) AS message_count
    FROM threads t
    JOIN "user" u ON u.id = t.user_id
    ${filter}
    ORDER BY t.updated_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `)

  return rowsOf<Record<string, unknown>>(result).map((row) => ({
    thread_id: String(row.thread_id),
    user_id: String(row.user_id),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    title: (row.title as string | null) ?? null,
    message_count: Number(row.message_count ?? 0),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  }))
}

/**
 * Per-user usage, for the Usage tab's leaderboard and the per-user drill-down.
 *
 * One row per user who has ever sent a message. `last_active` is the timestamp
 * of their most recent *user* message (assistant replies don't count as the
 * user showing up).
 *
 * The mode list is a LEFT JOIN LATERAL rather than a correlated subquery: it
 * runs once per surviving row instead of once per user before the join, and the
 * `LIMIT` is applied before the array is built so a user with hundreds of
 * threads doesn't aggregate them all to display a handful of names.
 */
export async function queryUserUsage(limit = 25): Promise<AdminUserUsage[]> {
  const d = await db()
  const result = await d.execute(sql`
    SELECT
      u.id AS user_id,
      u.name,
      u.email,
      count(DISTINCT t.id)::int                        AS threads,
      count(m.id)::int                                 AS messages,
      max(m.created_at) FILTER (WHERE m.role = 'user') AS last_active,
      u.created_at                                     AS signed_up,
      coalesce(modes.list, '{}')                       AS modes
    FROM "user" u
    JOIN threads t  ON t.user_id = u.id
    JOIN messages m ON m.thread_id = t.id
    LEFT JOIN LATERAL (
      SELECT array_agg(DISTINCT t2.metadata->>'modeId') AS list
      FROM threads t2
      WHERE t2.user_id = u.id
        AND t2.metadata->>'modeId' IS NOT NULL
    ) modes ON true
    GROUP BY u.id, u.name, u.email, u.created_at, modes.list
    HAVING count(m.id) > 0
    ORDER BY max(m.created_at) FILTER (WHERE m.role = 'user') DESC NULLS LAST
    LIMIT ${limit}
  `)

  return rowsOf<Record<string, unknown>>(result).map((row) => ({
    user_id: String(row.user_id),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    threads: Number(row.threads ?? 0),
    messages: Number(row.messages ?? 0),
    last_active: toIso(row.last_active),
    signed_up: toIso(row.signed_up),
    modes: Array.isArray(row.modes) ? (row.modes as string[]) : [],
  }))
}