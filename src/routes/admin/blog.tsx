/**
 * /admin/blog — blog traffic from PostHog.
 *
 * Reads `/api/admin/blog` (admin-gated server-side) and renders daily views plus
 * a top-posts table.
 *
 * Handles three distinct states deliberately, because "not connected yet" is a
 * real and expected state here — analytics are off app-side and the domain
 * isn't enabled on the PostHog project:
 *
 *   1. not configured -> a short explanatory note, NOT an empty chart
 *   2. configured but the query failed -> the error text
 *   3. configured and working -> the charts
 *
 * Collapsing (1) into (3) would render an empty graph that looks like a bug.
 */
import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Area, AreaChart, CartesianGrid } from 'recharts'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '#/components/ui/chart'
import type { BlogViewsResult } from '#/lib/admin-posthog'
import {
  Loading,
  PageHeader,
  PageShell,
  Panel,
  Stat,
  StatGrid,
} from './-_components'

export const Route = createFileRoute('/admin/blog')({
  component: AdminBlog,
})

const CHART_CONFIG = {
  views: { label: 'Views', color: 'var(--color-lagoon-deep)' },
} satisfies ChartConfig

/** `2026-10-12` -> `Oct 12`. Parsed at noon UTC to dodge timezone shifting. */
function shortDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function AdminBlog() {
  const [data, setData] = useState<BlogViewsResult | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const ac = new AbortController()
    ;(async () => {
      try {
        const res = await fetch('/api/admin/blog', { signal: ac.signal })
        // 401/403 means the route gate already refused; nothing to render here.
        if (res.status === 401 || res.status === 403) return
        if (!res.ok) throw new Error(`Failed to load (${res.status})`)
        const json = (await res.json()) as { blog: BlogViewsResult }
        setData(json.blog)
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setData({
          configured: true,
          error: err instanceof Error ? err.message : 'Failed to load',
          totalViews: 0,
          uniqueVisitors: 0,
          topPosts: [],
          daily: [],
        })
      } finally {
        setLoading(false)
      }
    })()
    return () => ac.abort()
  }, [])

  return (
    <PageShell>
      <PageHeader
        title="Blog"
        subtitle="Traffic to /blog/* posts, from PostHog."
      />

      {loading ? (
        <Loading label="Loading blog analytics…" />
      ) : !data ? (
        <Loading label="Loading blog analytics…" />
      ) : !data.configured ? (
        <NotConfigured />
      ) : data.error ? (
        <p className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive">
          {data.error}
        </p>
      ) : data.totalViews === 0 ? (
        <NoViewsYet />
      ) : (
        <>
          <StatGrid>
            <Stat label="Total views" value={data.totalViews} accent />
            <Stat label="Unique visitors" value={data.uniqueVisitors} />
            <Stat label="Posts viewed" value={data.topPosts.length} />
          </StatGrid>

          <div className="rounded-3xl border border-[var(--line)]/40 bg-[var(--surface)]/60 p-4 shadow-sm backdrop-blur-xl">
            <h2 className="mb-2 text-sm font-semibold">Daily views</h2>
            <ChartContainer config={CHART_CONFIG} className="h-56 w-full">
              <AreaChart
                data={data.daily.map((d) => ({ ...d, label: shortDay(d.day) }))}
                margin={{ left: 4, right: 8, top: 8 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <ChartTooltip
                  content={<ChartTooltipContent labelFormatter={(l) => String(l)} />}
                />
                <Area
                  dataKey="views"
                  type="monotone"
                  stroke="var(--color-views)"
                  fill="var(--color-views)"
                  fillOpacity={0.15}
                />
              </AreaChart>
            </ChartContainer>
          </div>

          <Panel title="Top posts" count={data.topPosts.length}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Post</TableHead>
                  <TableHead>Path</TableHead>
                  <TableHead className="text-right">Views</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.topPosts.map((p) => (
                  <TableRow key={p.path}>
                    <TableCell className="font-medium">{p.title}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {p.path}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {p.views.toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
                {data.topPosts.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3}>
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        No blog views in this window.
                      </p>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Panel>
        </>
      )}
    </PageShell>
  )
}

/** Analytics wired but no personal token yet. */
function NotConfigured() {
  return (
    <div className="rounded-3xl border border-[var(--line)]/40 bg-[var(--surface)]/60 p-6 text-center">
      <h2 className="text-sm font-semibold">PostHog not connected</h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">
        Blog analytics needs a PostHog <strong>personal API token</strong> and
        your project id, set as Worker secrets. The public key already in the app
        can capture events but cannot read them back.
      </p>
    </div>
  )
}

/**
 * Configured and working, but zero views in the window.
 *
 * Almost always means capture is still off, so this says so instead of showing
 * a flat empty chart.
 */
function NoViewsYet() {
  return (
    <div className="rounded-3xl border border-[var(--line)]/40 bg-[var(--surface)]/60 p-6 text-center">
      <h2 className="text-sm font-semibold">No blog views recorded yet</h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">
        PostHog is connected but has captured nothing for{' '}
        <code className="text-xs">/blog/*</code> in this window. Check that
        analytics are enabled and your deployment domain is allowed in PostHog.
      </p>
    </div>
  )
}