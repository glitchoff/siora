/**
 * Admin usage charts — when people last showed up, and how they use the product.
 *
 * Built on the same shadcn `chart.tsx` (recharts 3.x) as `-charts.tsx`, so
 * colours come from the theme rather than hard-coded hex.
 *
 * Fetching is separate from rendering for the same reason as `-charts.tsx`: a
 * refused admin (401/403) renders nothing instead of crashing a chart.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '#/components/ui/chart'
import type { AdminUserUsage, UsagePatterns } from '#/lib/admin-queries'
import { useVisibleRows } from '#/lib/admin-store'
import { useTableState } from './-table'

const ACTIVITY_CONFIG = {
  users: { label: 'Users', color: 'var(--color-lagoon-deep)' },
} satisfies ChartConfig

const HOUR_CONFIG = {
  messages: { label: 'Messages', color: 'var(--color-lagoon)' },
} satisfies ChartConfig

const DEPTH_CONFIG = {
  threads: { label: 'Threads', color: 'var(--color-chart-4, var(--lagoon))' },
} satisfies ChartConfig

const MODEL_CONFIG = {
  requests: { label: 'Requests', color: 'var(--color-lagoon-deep)' },
} satisfies ChartConfig

/** Buckets arrive in SQL order; fix the display order and the labels here. */
const ACTIVITY_ORDER = ['today', '1-7d', '7-30d', '30d+', 'never']
const ACTIVITY_LABEL: Record<string, string> = {
  today: 'Today',
  '1-7d': '1–7 days',
  '7-30d': '7–30 days',
  '30d+': '30+ days',
  never: 'Never',
}

const DEPTH_ORDER = ['1', '2-3', '4-10', '11-30', '30+']
const DEPTH_LABEL: Record<string, string> = {
  '1': '1 msg',
  '2-3': '2–3',
  '4-10': '4–10',
  '11-30': '11–30',
  '30+': '30+',
}

function useUsage() {
  const [data, setData] = useState<UsagePatterns | null>(null)
  const [users, setUsers] = useState<AdminUserUsage[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const ac = new AbortController()
    ;(async () => {
      try {
        const res = await fetch('/api/admin/usage', { signal: ac.signal })
        if (res.status === 401 || res.status === 403) return
        if (!res.ok) throw new Error(`Failed to load usage (${res.status})`)
        const body = (await res.json()) as {
          usage: UsagePatterns
          users: AdminUserUsage[]
        }
        setData(body.usage)
        setUsers(body.users ?? [])
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof Error ? err.message : 'Failed to load usage')
      }
    })()
    return () => ac.abort()
  }, [])

  return { data, users, error }
}

function Section({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      <div className="mb-4">
        <h2 className="text-sm font-medium">{title}</h2>
        {hint ? (
          <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
        ) : null}
      </div>
      {children}
    </section>
  )
}

export function UsageCharts() {
  const { data, users, error } = useUsage()

  if (error) {
    return (
      <p className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive">
        {error}
      </p>
    )
  }

  if (!data) {
    return (
      <p className="text-sm text-muted-foreground">Loading usage patterns…</p>
    )
  }

  const activity = ACTIVITY_ORDER.map((bucket) => ({
    bucket,
    label: ACTIVITY_LABEL[bucket] ?? bucket,
    users: data.lastActivity.find((b) => b.bucket === bucket)?.users ?? 0,
  }))

  const depth = DEPTH_ORDER.map((bucket) => ({
    bucket,
    label: DEPTH_LABEL[bucket] ?? bucket,
    threads: data.threadDepth.find((b) => b.bucket === bucket)?.threads ?? 0,
  }))

  const hour = data.hourOfDay.map((h) => ({
    label: String(h.hour).padStart(2, '0'),
    messages: h.messages,
  }))

  const models = data.modelMix.slice(0, 10).map((m) => ({
    label: m.model,
    requests: m.requests,
  }))

  const activation =
    data.totalUsers > 0
      ? Math.round(((data.totalUsers - data.neverActivated) / data.totalUsers) * 100)
      : 0

  return (
    <div className="space-y-5">
      <Section
        title="Last activity"
        hint={`${data.totalUsers} users · ${activation}% have sent at least one message`}
      >
        <ChartContainer config={ACTIVITY_CONFIG} className="h-[240px] w-full">
          <BarChart data={activity} margin={{ left: 4, right: 4 }}>
            <CartesianGrid vertical={false} strokeOpacity={0.25} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
            <YAxis tickLine={false} axisLine={false} fontSize={12} width={32} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="users" fill="var(--color-users)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ChartContainer>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section
          title="Messages per user"
          hint="Only users who have sent at least one message"
        >
          <dl className="grid grid-cols-3 gap-3 text-center">
            {[
              { k: 'Median', v: data.messagesPerUser.median },
              { k: 'Mean', v: data.messagesPerUser.mean },
              { k: 'p90', v: data.messagesPerUser.p90 },
            ].map(({ k, v }) => (
              <div key={k} className="rounded-xl border border-[var(--line)] py-3">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="mt-1 text-xl font-medium tabular-nums">
                  {Math.round(v)}
                </dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title="Thread depth" hint="User messages per thread">
          <ChartContainer config={DEPTH_CONFIG} className="h-[180px] w-full">
            <BarChart data={depth} margin={{ left: 4, right: 4 }}>
              <CartesianGrid vertical={false} strokeOpacity={0.25} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
              <YAxis tickLine={false} axisLine={false} fontSize={12} width={32} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="threads" fill="var(--color-threads)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartContainer>
        </Section>
      </div>

      <Section title="Hour of day" hint="Messages by hour, UTC">
        <ChartContainer config={HOUR_CONFIG} className="h-[200px] w-full">
          <BarChart data={hour} margin={{ left: 4, right: 4 }}>
            <CartesianGrid vertical={false} strokeOpacity={0.25} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              fontSize={11}
              interval={1}
            />
            <YAxis tickLine={false} axisLine={false} fontSize={12} width={32} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="messages" fill="var(--color-messages)" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ChartContainer>
      </Section>

      {models.length > 0 ? (
        <Section title="Model mix" hint="Requests per model, last 30 days">
          <ChartContainer config={MODEL_CONFIG} className="h-[260px] w-full">
            <BarChart data={models} layout="vertical" margin={{ left: 8, right: 12 }}>
              <CartesianGrid horizontal={false} strokeOpacity={0.25} />
              <XAxis type="number" tickLine={false} axisLine={false} fontSize={12} />
              <YAxis
                type="category"
                dataKey="label"
                tickLine={false}
                axisLine={false}
                fontSize={11}
                width={150}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="requests" fill="var(--color-requests)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ChartContainer>
        </Section>
      ) : (
        <Section title="Model mix" hint="Requests per model, last 30 days">
          <p className="text-sm text-muted-foreground">
            No token usage recorded in this window.
          </p>
        </Section>
      )}

      <Section
        title="Users by last activity"
        hint="Newest activity first. Each row links to that user's conversations."
      >
        <UserUsageTable users={users} />
      </Section>
    </div>
  )
}

/**
 * Per-user table with sort and filter.
 *
 * Split out so the hooks below run unconditionally — the parent returns early
 * on error/loading, and a hook after that early return would change hook order
 * between renders.
 */
function UserUsageTable({ users }: { users: AdminUserUsage[] }) {
  // Same read-time filter every other tab uses. The usage rows come from a
  // non-streamed endpoint, but the function only needs an `email` field.
  const visible = useVisibleRows(users)

  const cols = useMemo(
    () => ({
      user: { get: (u: AdminUserUsage) => u.name || u.email, type: 'text' as const },
      threads: { get: (u: AdminUserUsage) => u.threads, type: 'number' as const },
      messages: { get: (u: AdminUserUsage) => u.messages, type: 'number' as const },
      last_active: { get: (u: AdminUserUsage) => u.last_active, type: 'date' as const },
    }),
    [],
  )

  const table = useTableState(visible, {
    columns: cols,
    defaultSort: 'last_active',
    defaultDir: 'desc',
    searchFields: [(u) => u.name, (u) => u.email],
    filters: {
      all: () => true,
      active7d: (u) =>
        !!u.last_active &&
        Date.now() - new Date(u.last_active).getTime() < 7 * 86_400_000,
      dormant: (u) =>
        !u.last_active ||
        Date.now() - new Date(u.last_active).getTime() >= 30 * 86_400_000,
      multi: (u) => u.threads > 1,
    },
  })

  if (users.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No users have sent a message yet.
      </p>
    )
  }

  const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'active7d', label: 'Active 7d' },
    { key: 'dormant', label: 'Dormant 30d+' },
    { key: 'multi', label: 'More than 1 thread' },
  ] as const

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={table.query}
          onChange={(e) => table.setQuery(e.target.value)}
          placeholder="Search name or email…"
          className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-transparent px-3 text-sm outline-none focus-visible:border-ring"
        />
        {FILTERS.map((f) => {
          const active = (table.filterKey ?? 'all') === f.key
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => table.setFilterKey(active ? null : f.key)}
              className={`h-8 rounded-lg border px-2.5 text-xs transition-colors ${
                active
                  ? 'border-[var(--lagoon)] bg-[var(--lagoon)]/12 text-foreground'
                  : 'border-[var(--line)] text-muted-foreground hover:text-foreground'
              }`}
            >
              {f.label}
            </button>
          )
        })}
        <span className="text-xs text-muted-foreground">
          {table.rows.length} of {users.length}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--line)] text-left text-xs text-muted-foreground">
              <th {...table.sortProps('user')} className="py-2 pr-3 font-medium">
                User {table.sortIcon('user')}
              </th>
              <th
                {...table.sortProps('threads')}
                className="py-2 pr-3 text-right font-medium"
              >
                Threads {table.sortIcon('threads')}
              </th>
              <th
                {...table.sortProps('messages')}
                className="py-2 pr-3 text-right font-medium"
              >
                Messages {table.sortIcon('messages')}
              </th>
              <th className="py-2 pr-3 font-medium">Agents used</th>
              <th {...table.sortProps('last_active')} className="py-2 font-medium">
                Last active {table.sortIcon('last_active')}
              </th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((u) => (
              <tr
                key={u.user_id}
                className="border-b border-[var(--line)] last:border-0"
              >
                <td className="py-2 pr-3">
                  <Link
                    to="/admin/conversations"
                    search={{ userId: u.user_id }}
                    className="hover:underline"
                  >
                    {u.name || u.email || u.user_id.slice(0, 8)}
                  </Link>
                  {u.name && u.email ? (
                    <span className="block text-xs text-muted-foreground">
                      {u.email}
                    </span>
                  ) : null}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{u.threads}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{u.messages}</td>
                <td className="py-2 pr-3 text-xs text-muted-foreground">
                  {u.modes.length > 0 ? u.modes.join(', ') : '—'}
                </td>
                <td className="py-2 text-xs text-muted-foreground">
                  {u.last_active ? new Date(u.last_active).toLocaleString() : '—'}
                </td>
              </tr>
            ))}
            {table.rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                  No matches.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  )
}
