/**
 * /admin/subscriptions — every subscription row and its owner.
 *
 * Streams from `/api/admin/subscriptions` into the zustand store. Includes
 * cancelled and expired rows on purpose: "who churned and when" is the main
 * reason to look at this tab.
 *
 * Search is client-side here, unlike the Users tab: this table is small enough
 * to be fully in memory once streamed, and it re-filters against the already
 * received rows rather than re-querying.
 */
import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { matchesSearch, consumeNdjson, useAdminStore, useVisibleRows } from '#/lib/admin-store'
import { useTableState } from './-table'
import type { AdminSubscription } from '#/lib/admin-queries'
import {
  Loading,
  PageHeader,
  PageShell,
  Panel,
  PlanBadge,
  SearchInput,
  formatDate,
} from './-_components'

export const Route = createFileRoute('/admin/subscriptions')({
  component: AdminSubscriptions,
})

function AdminSubscriptions() {
  const subs = useAdminStore((s) => s.subscriptions)
  const search = useAdminStore((s) => s.search)
  const setSearch = useAdminStore((s) => s.setSearch)

  useEffect(() => {
    const ac = new AbortController()
    void consumeNdjson<import('#/lib/admin-queries').AdminSubscription>(
      '/api/admin/subscriptions',
      'subscriptions',
      ac.signal,
    )
    return () => ac.abort()
  }, [])

  const visibleSubs = useVisibleRows(subs.rows)
  const filtered = visibleSubs.filter((s) =>
    matchesSearch(search, s.name, s.email, s.plan, s.status),
  )

  const table = useTableState(filtered, {
    columns: {
      user: { get: (s: AdminSubscription) => s.name || s.email, type: 'text' as const },
      plan: { get: (s: AdminSubscription) => s.plan, type: 'text' as const },
      provider: { get: (s: AdminSubscription) => s.provider, type: 'text' as const },
      renews: {
        get: (s: AdminSubscription) => s.current_period_end,
        type: 'date' as const,
      },
    },
    defaultSort: 'renews',
    defaultDir: 'desc',
  })

  return (
    <PageShell>
      <PageHeader
        title="Subscriptions"
        subtitle="Every plan row, including cancelled and expired."
      />

      <Panel
        title="All subscriptions"
        count={filtered.length}
        action={
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search name or email…"
          />
        }
      >
        {subs.error && (
          <p className="px-4 pt-3 text-sm text-destructive">{subs.error}</p>
        )}

        {filtered.length === 0 && subs.loading ? (
          <Loading label="Loading subscriptions…" />
        ) : (
          <>
            {subs.loading && (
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
                  <TableHead {...table.sortProps('provider')}>
                    Provider {table.sortIcon('provider')}
                  </TableHead>
                  <TableHead {...table.sortProps('renews')} className="text-right">
                    Renews {table.sortIcon('renews')}
                  </TableHead>
                  <TableHead className="text-right">Started</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.rows.map((s) => (
                  <TableRow key={s.user_id}>
                    <TableCell>
                      <p className="font-medium">{s.name || '—'}</p>
                      <p className="text-xs text-muted-foreground">{s.email}</p>
                    </TableCell>
                    <TableCell>
                      <PlanBadge plan={s.plan} status={s.status} />
                      {s.cancel_at_period_end && (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          cancels at period end
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <p className="text-sm">{s.provider ?? '—'}</p>
                      {/* The provider subscription id is what you paste into a
                          support ticket, so show it rather than dropping it. */}
                      <p className="font-mono text-xs text-muted-foreground">
                        {s.provider_subscription_id ?? 'no provider id'}
                      </p>
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatDate(s.current_period_end)}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatDate(s.created_at)}
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        {subs.rows.length === 0
                          ? 'No subscriptions yet.'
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