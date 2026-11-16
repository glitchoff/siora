/**
 * /admin — Overview tab: platform counters + the newest users.
 *
 * Stats come from the route loader (one row, nothing to stream). The newest
 * users table streams: rows land in the zustand store a chunk at a time and the
 * table renders whatever has arrived, so the first rows paint without waiting for
 * the whole table.
 *
 * The API route behind both re-checks the admin session server-side, so this
 * page's own gating is a UI convenience only.
 */
import { createFileRoute, defer, Await, useLoaderData } from '@tanstack/react-router'
import { Suspense, useEffect } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { consumeNdjson, useAdminStore, useVisibleRows } from '#/lib/admin-store'
import {
  Loading,
  PageHeader,
  PageShell,
  Panel,
  PlanBadge,
  Stat,
  StatGrid,
  formatDate,
} from './-_components'
import { TrendsCharts } from './-charts'

export const Route = createFileRoute('/admin/')({
  // Runs in the BROWSER (spa mode), so this is a plain same-origin fetch; the
  // session cookie rides along and /api/admin/stats does the real auth check.
  loader: () => ({ stats: defer(fetchStats()) }),
  component: AdminOverview,
})

interface StatsResult {
  stats: import('#/lib/admin-queries').AdminStats | null
  error: string | null
  status: number | null
}

/**
 * Never throws on 401/403.
 *
 * Loaders run BEFORE the layout's AdminGate renders, so a non-admin (or signed
 * out) visitor hits this loader first. Throwing here replaced the intended
 * "Admins only" screen with a router error page — the gate never got a chance to
 * explain itself. Returning null lets the gate do its job.
 */
async function fetchStats(): Promise<StatsResult> {
  try {
    const res = await fetch('/api/admin/stats')
    if (res.status === 401 || res.status === 403) {
      return { stats: null, error: null, status: res.status }
    }
    if (!res.ok) {
      return { stats: null, error: `Failed to load stats (${res.status})`, status: res.status }
    }
    const data = (await res.json()) as { stats: import('#/lib/admin-queries').AdminStats }
    return { stats: data.stats, error: null, status: 200 }
  } catch (err) {
    return {
      stats: null,
      error: err instanceof Error ? err.message : 'Failed to load stats',
      status: null,
    }
  }
}

function AdminOverview() {
  const { stats } = useLoaderData({ from: '/admin/' })
  const users = useAdminStore((s) => s.users)
  const visible = useVisibleRows(users.rows)

  // Fetch the recent-users stream on mount, aborting if we unmount mid-stream.
  useEffect(() => {
    const ac = new AbortController()
    void consumeNdjson<import('#/lib/admin-queries').AdminUser>(
      '/api/admin/users',
      'users',
      ac.signal,
    )
    return () => ac.abort()
  }, [])

  return (
    <PageShell>
      <PageHeader
        title="Overview"
        subtitle="Platform health, billing and recent signups."
      />

      <Suspense fallback={<StatGrid>{skeletonStats()}</StatGrid>}>
        <Await promise={stats}>
          {(r) =>
            r.error ? (
              <p className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive">
                {r.error}
              </p>
            ) : !r.stats ? null : (
              <StatGrid>
                <Stat label="Total users" value={r.stats.total_users} />
                <Stat label="New (7d)" value={r.stats.new_users_7d} />
                <Stat label="New (30d)" value={r.stats.new_users_30d} />
                <Stat label="Active subs" value={r.stats.active_subs} />
                <Stat label="Pro" value={r.stats.pro_subs} accent />
                <Stat label="Max" value={r.stats.max_subs} />
                <Stat label="Paid orders" value={r.stats.paid_orders} />
                <Stat label="Revenue" value={r.stats.revenue} prefix="$" />
                <Stat
                  label="Credits outstanding"
                  value={r.stats.credits_outstanding}
                  format={(n) => Math.round(n).toLocaleString()}
                />
                <Stat label="Threads" value={r.stats.total_threads} />
                <Stat label="Messages" value={r.stats.total_messages} />
                <Stat label="Messages (7d)" value={r.stats.messages_7d} />
              </StatGrid>
            )
          }
        </Await>
      </Suspense>

      {/* ── Charts ── */}
      <TrendsCharts />

      <Panel
        title="Newest users"
        count={visible.length}
        action={
          users.loading ? (
            <span className="text-xs text-muted-foreground">Streaming…</span>
          ) : null
        }
      >
        {visible.length === 0 && users.loading ? (
          <Loading label="Loading users…" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead className="text-right">Credits</TableHead>
                <TableHead className="text-right">Joined</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <p className="font-medium">{u.name || '—'}</p>
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                  </TableCell>
                  <TableCell>
                    <PlanBadge plan={u.plan} status={u.status} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {Math.round(u.credits).toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {formatDate(u.created_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </PageShell>
  )
}

/** Placeholder tiles so the grid doesn't collapse while stats load. */
function skeletonStats() {
  return Array.from({ length: 12 }, (_, i) => (
    <div
      key={i}
      className="h-[70px] animate-pulse rounded-2xl border border-[var(--line)]/40 bg-[var(--surface)]/60"
    />
  ))
}