/**
 * Admin charts — daily signups, messages and revenue.
 *
 * Built on the existing shadcn `chart.tsx` (recharts 3.x), so colours come from
 * the theme rather than hard-coded hex, and the tooltip matches the rest of the
 * app.
 *
 * Fetching is deliberately separate from rendering: `fetchTrends` is the
 * network call, the components below are pure. That keeps the 401 case from
 * turning into a chart-crash — a refused admin simply renders nothing.
 */
import { useEffect, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '#/components/ui/chart'
import type { AdminTrendPoint } from '#/lib/admin-queries'

const CONFIG = {
  signups: { label: 'Signups', color: 'var(--color-lagoon-deep)' },
  messages: { label: 'Messages', color: 'var(--color-lagoon)' },
  revenue: { label: 'Revenue', color: 'var(--color-chart-4, var(--lagoon))' },
} satisfies ChartConfig

/** `2026-10-12` -> `Oct 12`. Parsed as local-noon to dodge timezone shifts. */
function shortDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function money(n: number): string {
  return `$${n.toFixed(2)}`
}

export function TrendsCharts() {
  const [rows, setRows] = useState<AdminTrendPoint[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const ac = new AbortController()
    ;(async () => {
      try {
        const res = await fetch('/api/admin/trends', { signal: ac.signal })
        // 401/403 just means "not an admin" — the route gate already handles the
        // UI, so render nothing rather than showing an error on the dashboard.
        if (res.status === 401 || res.status === 403) return
        if (!res.ok) throw new Error(`Failed to load trends (${res.status})`)
        const data = (await res.json()) as { trends: AdminTrendPoint[] }
        setRows(data.trends)
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof Error ? err.message : 'Failed to load trends')
      }
    })()
    return () => ac.abort()
  }, [])

  if (error) {
    return (
      <p className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive">
        {error}
      </p>
    )
  }
  if (!rows) {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartSkeleton />
        <ChartSkeleton />
      </div>
    )
  }

  const data = rows.map((r) => ({ ...r, label: shortDay(r.day) }))
  const totalRevenue = data.reduce((sum, r) => sum + r.revenue, 0)

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Activity — signups and messages share a count axis. */}
      <ChartCard title="Activity" subtitle={`${rows.length} days`}>
        <ChartContainer config={CONFIG} className="h-56 w-full">
          <LineChart data={data} margin={{ left: 4, right: 8, top: 8 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <ChartTooltip
              content={
                <ChartTooltipContent labelFormatter={(l) => String(l)} />
              }
            />
            <Line
              dataKey="messages"
              type="monotone"
              stroke="var(--color-messages)"
              strokeWidth={2}
              dot={false}
            />
            <Line
              dataKey="signups"
              type="monotone"
              stroke="var(--color-signups)"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ChartContainer>
      </ChartCard>

      {/* Revenue — its own chart rather than a third line, because dollars and
          counts don't belong on the same axis. */}
      <ChartCard
        title="Revenue"
        subtitle={`${money(totalRevenue)} over ${rows.length} days`}
      >
        <ChartContainer config={CONFIG} className="h-56 w-full">
          <AreaChart data={data} margin={{ left: 4, right: 8, top: 8 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={(l) => String(l)}
                  indicator="line"
                />
              }
            />
            <Area
              dataKey="revenue"
              type="monotone"
              stroke="var(--color-revenue)"
              fill="var(--color-revenue)"
              fillOpacity={0.15}
            />
          </AreaChart>
        </ChartContainer>
      </ChartCard>
    </div>
  )
}

/** Daily signups as bars — a separate small chart for the growth question. */
export function SignupChart({ rows }: { rows: AdminTrendPoint[] }) {
  const data = rows.map((r) => ({ ...r, label: shortDay(r.day) }))
  return (
    <ChartContainer config={CONFIG} className="h-40 w-full">
      <BarChart data={data} margin={{ left: 4, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <ChartTooltip
          content={<ChartTooltipContent labelFormatter={(l) => String(l)} />}
        />
        <Bar dataKey="signups" fill="var(--color-signups)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartContainer>
  )
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-3xl border border-[var(--line)]/40 bg-[var(--surface)]/60 p-4 shadow-sm backdrop-blur-xl">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">{title}</h2>
        {subtitle && (
          <span className="text-xs text-muted-foreground">{subtitle}</span>
        )}
      </div>
      {children}
    </div>
  )
}

function ChartSkeleton() {
  return (
    <div className="rounded-3xl border border-[var(--line)]/40 bg-[var(--surface)]/60 p-4 shadow-sm backdrop-blur-xl">
      <div className="h-4 w-24 animate-pulse rounded bg-[var(--line)]/30" />
      <div className="mt-3 h-56 w-full animate-pulse rounded-xl bg-[var(--line)]/20" />
    </div>
  )
}