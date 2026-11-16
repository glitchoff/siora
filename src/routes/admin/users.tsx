/**
 * /admin/users — every user, with plan, credits and activity.
 *
 * Rows stream from `/api/admin/users` into the zustand store in chunks, so the
 * table fills in progressively instead of waiting on all 500 rows.
 *
 * Search is debounced and sent to the API (`?search=`), which narrows with an
 * indexed ILIKE. Doing it server-side matters here: the full table isn't in
 * memory until it finishes streaming, so client-side-only filtering would show
 * partial results. The `runId` guard in the store discards chunks from a search
 * that has since been replaced.
 */
import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { Button } from '#/components/ui/button'
import { matchesSearch, consumeNdjson, useAdminStore, useVisibleRows } from '#/lib/admin-store'
import { useTableState } from './-table'
import type { AdminUser } from '#/lib/admin-queries'
import {
  Loading,
  PageHeader,
  PageShell,
  Panel,
  PlanBadge,
  SearchInput,
  FilterChips,
  formatDate,
} from './-_components'

export const Route = createFileRoute('/admin/users')({
  component: AdminUsers,
})

/** Wait this long after the last keystroke before hitting the API. */
const SEARCH_DEBOUNCE_MS = 250

function AdminUsers() {
  const users = useAdminStore((s) => s.users)
  const search = useAdminStore((s) => s.search)
  const setSearch = useAdminStore((s) => s.setSearch)
  const [running, setRunning] = useState<string | null>(null)
  const [runResult, setRunResult] = useState<Record<string, string>>({})

  async function runSchedules(userId: string) {
    setRunning(userId)
    setRunResult((r) => ({ ...r, [userId]: 'Running…' }))
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/run-schedules`, {
        method: 'POST',
      })
      const data = (await res.json().catch(() => ({}))) as {
        ran?: { scheduleId: string; agentId: string; status: string }[]
        error?: string
      }
      if (!res.ok) {
        setRunResult((r) => ({ ...r, [userId]: data.error ?? `HTTP ${res.status}` }))
      } else {
        const summary = (data.ran ?? []).map((x) => `${x.agentId}: ${x.status}`).join(', ')
        setRunResult((r) => ({ ...r, [userId]: data.ran?.length ? summary : 'No schedules' }))
      }
    } catch (e) {
      setRunResult((r) => ({ ...r, [userId]: e instanceof Error ? e.message : 'Failed' }))
    } finally {
      setRunning(null)
    }
  }

  useEffect(() => {
    const ac = new AbortController()
    // Debounced: without it every keystroke would cancel and restart the stream.
    const t = setTimeout(() => {
      const q = encodeURIComponent(search)
      void consumeNdjson<import('#/lib/admin-queries').AdminUser>(
        `/api/admin/users?search=${q}`,
        'users',
        ac.signal,
      )
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      clearTimeout(t)
      ac.abort()
    }
  }, [search])

  // Hidden accounts are dropped at read time, not in the store, so toggling the
  // filter off brings rows straight back.
  const visible = useVisibleRows(users.rows)
  const filtered = visible.filter((u) => matchesSearch(search, u.name, u.email))

  const table = useTableState(filtered, {
    columns: {
      user: { get: (u: AdminUser) => u.name || u.email, type: 'text' as const },
      plan: { get: (u: AdminUser) => u.plan, type: 'text' as const },
      credits: { get: (u: AdminUser) => u.credits, type: 'number' as const },
      threads: { get: (u: AdminUser) => u.thread_count, type: 'number' as const },
      messages: { get: (u: AdminUser) => u.message_count, type: 'number' as const },
      joined: { get: (u: AdminUser) => u.created_at, type: 'date' as const },
    },
    defaultSort: 'joined',
    defaultDir: 'desc',
    filters: {
      paying: (u) => !!u.plan && u.plan !== 'free',
      free: (u) => !u.plan || u.plan === 'free',
      active: (u) => u.message_count > 0,
      never: (u) => u.message_count === 0,
      hasCredits: (u) => u.credits > 0,
    },
  })

  const FILTERS = [
    { key: 'paying', label: 'Paying' },
    { key: 'free', label: 'Free' },
    { key: 'active', label: 'Has chatted' },
    { key: 'never', label: 'Never chatted' },
    { key: 'hasCredits', label: 'Has credits' },
  ]

  return (
    <PageShell>
      <PageHeader
        title="Users"
        subtitle="Everyone with an account, their plan and their credit balance."
      />

      <Panel
        title="All users"
        count={table.rows.length}
        action={
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <FilterChips
              options={FILTERS}
              active={table.filterKey}
              onChange={table.setFilterKey}
            />
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search name or email…"
            />
          </div>
        }
      >
        {users.error && (
          <p className="px-4 pt-3 text-sm text-destructive">{users.error}</p>
        )}

        {filtered.length === 0 && users.loading ? (
          <Loading label="Loading users…" />
        ) : (
          <>
            {users.loading && (
              <p className="px-4 pt-3 text-xs text-muted-foreground">
                Streaming… {filtered.length} so far
              </p>
            )}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead {...table.sortProps('user')}>
                    User {table.sortIcon('user')}
                  </TableHead>
                  <TableHead {...table.sortProps('plan')}>
                    Plan {table.sortIcon('plan')}
                  </TableHead>
                  <TableHead {...table.sortProps('credits')} className="text-right">
                    Credits {table.sortIcon('credits')}
                  </TableHead>
                  <TableHead {...table.sortProps('threads')} className="text-right">
                    Threads {table.sortIcon('threads')}
                  </TableHead>
                  <TableHead {...table.sortProps('messages')} className="text-right">
                    Messages {table.sortIcon('messages')}
                  </TableHead>
                  <TableHead {...table.sortProps('joined')} className="text-right">
                    Joined {table.sortIcon('joined')}
                  </TableHead>
                  <TableHead className="text-right">Schedules</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.rows.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <p className="font-medium">{u.name || '—'}</p>
                      <p className="text-xs text-muted-foreground">
                        {u.email}
                      </p>
                    </TableCell>
                    <TableCell>
                      <PlanBadge plan={u.plan} status={u.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {Math.round(u.credits).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {u.thread_count}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {u.message_count}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatDate(u.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={running === u.id}
                        onClick={() => runSchedules(u.id)}
                      >
                        {running === u.id ? 'Running…' : 'Run now'}
                      </Button>
                      {runResult[u.id] && (
                        <p className="mt-1 max-w-[12rem] text-xs text-muted-foreground">
                          {runResult[u.id]}
                        </p>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7}>
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        {users.rows.length === 0
                          ? 'No users yet.'
                          : 'No matches.'}
                      </p>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </>
        )}
      </Panel>
    </PageShell>
  )
}