/**
 * PostHog analytics queries for the admin dashboard — SERVER ONLY.
 *
 * Uses the PostHog **Query API** (HogQL over HTTP), not the capture API. That
 * needs a *personal access token* (`phx_...`), which is a different credential
 * from `VITE_PUBLIC_POSTHOG_KEY` — the latter is a write-only client key
 * shipped to the browser and cannot read anything back.
 *
 * ── Why this degrades instead of throwing ──
 *
 * Analytics are currently DISABLED app-side (`dev-config.ts` -> `analytics:
 * false`), and the deployment domain is not yet enabled on the PostHog project.
 * That means there is no data to show, and that may not be fixed for a while.
 * Throwing would take the whole admin dashboard down over a missing chart, so
 * every failure path here returns an explicit `configured: false` instead — the
 * UI then renders a short "not connected" note rather than an empty graph that
 * looks like a bug.
 */
export interface BlogDailyPoint {
  /** ISO date (YYYY-MM-DD). */
  day: string
  views: number
}

export interface BlogViewsResult {
  /** False when no personal token/project id is configured. */
  configured: boolean
  /** Set when configured but the request failed. */
  error: string | null
  /** Total /blog pageviews in the window. */
  totalViews: number
  /** Unique visitors in the window. */
  uniqueVisitors: number
  /** Per-post view counts, most viewed first. */
  topPosts: { path: string; title: string; views: number }[]
  /** Daily views across all blog posts. */
  daily: BlogDailyPoint[]
}

interface PosthogConfig {
  apiKey: string
  projectId: string
  host: string
}

/**
 * Read the token from the app's resolved bindings.
 *
 * Uses `getBindings()` rather than `process.env` directly: that helper merges
 * `process.env` with the Cloudflare `env`, so the SAME code path works in local
 * `vite dev` (reads `.env.local`) and in the Worker (reads `wrangler secret`).
 * Reaching for `process.env` alone would silently return undefined in
 * production, where secrets only exist as Worker bindings.
 *
 * Returns null when unconfigured — a normal state, not an error.
 */
async function getConfig(): Promise<PosthogConfig | null> {
  const { getBindings } = await import('./bindings.ts')
  const env = await getBindings()

  const apiKey = env.POSTHOG_API_KEY
  const projectId = env.POSTHOG_PROJECT_ID
  if (!apiKey || !projectId) return null

  // Default to US Cloud; EU projects use app.posthog.eu. Override if needed.
  const host = env.POSTHOG_HOST || 'https://us.posthog.com'
  return { apiKey, projectId, host: host.replace(/\/$/, '') }
}

/**
 * Run one HogQL query and return the rows.
 *
 * IMPORTANT: PostHog returns each row as a POSITIONAL ARRAY, not an object —
 * `SELECT count(*) AS views` comes back as `[[533]]`, not `[{views: 533}]`.
 * Reading these as objects yields `undefined` for every field, which
 * silently coerced to 0 rather than erroring. Destructure by position
 * (`const [views] = row`) or the dashboard just shows empty numbers.
 */
async function hogql<T>(
  cfg: PosthogConfig,
  query: string,
): Promise<T[]> {
  const res = await fetch(`${cfg.host}/api/projects/${cfg.projectId}/query/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: { kind: 'HogQLQuery', query },
    }),
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`PostHog ${res.status}: ${text.slice(0, 200)}`)
  }

  const json = (await res.json()) as { results?: unknown[] }
  return (json.results ?? []) as T[]
}

/**
 * Blog traffic for the last `days` days.
 *
 * Filters on `properties.$current_url LIKE '%/blog/%'`. The `properties.` prefix
 * is required — `$current_url` is an event *property*, not a top-level column,
 * and querying it bare fails with `hogql_query_error: Unable to resolve field`
 * (verified against the live API). This is the shape PostHog records for the
 * automatic `$pageview` (see `posthog-provider.tsx`), so it works against
 * events that were already captured, with no new tagging on the blog routes.
 *
 * `since` is computed client-side and interpolated into the HogQL string. It is
 * a clamped integer, never free text, so there is no injection surface here.
 *
 * NOTE ON DOMAINS: these queries are NOT scoped to a single host, so they
 * currently include traffic from sioralabs.com (the previous app) as well as
 * localhost. That is fine while the two share a project, but it should become a
 * `properties.$host IN (...)` filter once analytics are switched on and siora-ai
 * has its own domain.
 */
export async function queryBlogViews(days = 30): Promise<BlogViewsResult> {
  const cfg = await getConfig()
  if (!cfg) {
    return {
      configured: false,
      error: null,
      totalViews: 0,
      uniqueVisitors: 0,
      topPosts: [],
      daily: [],
    }
  }

  const window = Math.min(Math.max(Number(days) || 30, 1), 365)
  const since = new Date(Date.now() - window * 86400_000)
    .toISOString()
    .slice(0, 10)

  try {
    // Row shape is positional: [views, visitors]
    const [summaryRow] = await hogql<[number, number]>(
      cfg,
      `SELECT count(*) AS views, count(DISTINCT person_id) AS visitors
         FROM events
        WHERE event = '$pageview'
          AND properties.$current_url LIKE '%/blog/%'
          AND timestamp >= toDate('${since}')`,
    )

    // Row shape is positional: [path, views]
    const topRows = await hogql<[string, number]>(
      cfg,
      `SELECT
         replaceRegexpOne(properties.$current_url, '^https?://[^/]+', '') AS path,
         count(*) AS views
       FROM events
       WHERE event = '$pageview'
         AND properties.$current_url LIKE '%/blog/%'
         AND timestamp >= toDate('${since}')
       GROUP BY 1
       ORDER BY views DESC
       LIMIT 25`,
    )

    // Row shape is positional: [day, views]
    const dailyRows = await hogql<[string, number]>(
      cfg,
      `SELECT toDate(timestamp) AS day, count(*) AS views
         FROM events
        WHERE event = '$pageview'
          AND properties.$current_url LIKE '%/blog/%'
          AND timestamp >= toDate('${since}')
        GROUP BY 1
        ORDER BY 1 ASC`,
    )

    return {
      configured: true,
      error: null,
      totalViews: Number(summaryRow?.[0] ?? 0),
      uniqueVisitors: Number(summaryRow?.[1] ?? 0),
      topPosts: topRows.map(([path, views]) => ({
        path: String(path ?? ''),
        title: titleFromPath(String(path ?? '')),
        views: Number(views ?? 0),
      })),
      // PostHog returns only days that had traffic. Gap-fill them so the chart
      // shows a continuous axis instead of skipping empty days.
      daily: fillDays(
        dailyRows.map(([day, views]) => ({
          day: String(day ?? ''),
          views: Number(views ?? 0),
        })),
        window,
      ),
    }
  } catch (err) {
    return {
      configured: true,
      error: err instanceof Error ? err.message : 'PostHog query failed',
      totalViews: 0,
      uniqueVisitors: 0,
      topPosts: [],
      daily: [],
    }
  }
}

/**
 * Fill missing calendar days with zero so the chart has a continuous axis.
 *
 * PostHog only returns days that actually had a pageview, which would make a
 * sparse week render as a compressed axis with misleadingly even spacing.
 */
function fillDays(rows: BlogDailyPoint[], days: number): BlogDailyPoint[] {
  const byDay = new Map(rows.map((r) => [r.day, r.views]))
  const out: BlogDailyPoint[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10)
    out.push({ day: d, views: byDay.get(d) ?? 0 })
  }
  return out
}

/** `/blog/some-post` -> `Some post`, for a readable top-posts table. */
function titleFromPath(path: string): string {
  const slug = path.split('?')[0].replace(/\/$/, '').split('/').filter(Boolean).pop() ?? ''
  if (!slug) return path
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join(' ')
}