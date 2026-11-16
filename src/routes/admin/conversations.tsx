/**
 * /admin/conversations — recent threads across all users.
 *
 * READ-ONLY BY DESIGN: thread metadata only (title, owner, counts, timestamps).
 * Message bodies are never fetched, so transcripts can't leak into an admin
 * surface even by accident.
 *
 * Streams from `/api/admin/conversations`; search filters client-side over the
 * rows received so far.
 */
import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { matchesSearch, consumeNdjson, useAdminStore } from '#/lib/admin-store'
import { useTestFilter } from '#/lib/admin-test-filter'
import { useTableState } from './-table'
import type { AdminConversation } from '#/lib/admin-queries'
import {
  Loading,
  PageHeader,
  PageShell,
  Panel,
  SearchInput,
  formatDateTime,
} from './-_components'

export const Route = createFileRoute('/admin/conversations')({
  // `?userId=` narrows the stream to one user's threads. Applied server-side in
  // the query, not on the client: the stream is capped at MAX_ROWS, so a
  // client-side filter would only ever search the first page.
  validateSearch: (search: Record<string, unknown>) => ({
    userId: typeof search.userId === 'string' ? search.userId : undefined,
  }),
  component: AdminConversations,
})

function AdminConversations() {
  const { userId } = Route.useSearch()
  const convos = useAdminStore((s) => s.conversations)
  const search = useAdminStore((s) => s.conversationSearch)
  const setSearch = useAdminStore((s) => s.setConversationSearch)

  useEffect(() => {
    const ac = new AbortController()
    const qs = userId ? `?userId=${encodeURIComponent(userId)}` : ''
    void consumeNdjson<import('#/lib/admin-queries').AdminConversation>(
      `/api/admin/conversations${qs}`,
      'conversations',
      ac.signal,
    )
    return () => ac.abort()
  }, [userId])

  const isHidden = useTestFilter((s) => s.isHidden)
  const filtered = convos.rows
    .filter((c) => !isHidden(c.email))
    .filter((c) => matchesSearch(search, c.title, c.name, c.email))

  const table = useTableState(filtered, {
    columns: {
      title: { get: (c: AdminConversation) => c.title, type: 'text' as const },
      owner: { get: (c: AdminConversation) => c.name || c.email, type: 'text' as const },
      messages: { get: (c: AdminConversation) => c.message_count, type: 'number' as const },
      updated: { get: (c: AdminConversation) => c.updated_at, type: 'date' as const },
    },
    defaultSort: 'updated',
    defaultDir: 'desc',
  })

  return (
    <PageShell>
      <PageHeader
        title="Conversations"
        subtitle={
          userId
            ? 'Threads for one user. Message contents are not shown.'
            : 'Most recently active threads. Message contents are not shown.'
        }
      />

      {userId ? (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)]/60 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Filtered to user</span>
          <code className="truncate text-xs">{userId}</code>
          <Link
            to="/admin/conversations"
            search={{ userId: undefined }}
            className="ml-auto shrink-0 text-xs text-[var(--lagoon-deep)] hover:underline"
          >
            Clear
          </Link>
        </div>
      ) : null}

      <Panel
        title="Recent threads"
        count={filtered.length}
        action={
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search title or owner…"
          />
        }
      >
        {convos.error && (
          <p className="px-4 pt-3 text-sm text-destructive">{convos.error}</p>
        )}

        {filtered.length === 0 && convos.loading ? (
          <Loading label="Loading conversations…" />
        ) : (
          <>
            {convos.loading && (
              <p className="px-4 pt-3 text-xs text-muted-foreground">
                Streaming… {filtered.length} so far
              </p>
            )}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead {...table.sortProps('title')}>
                    Thread {table.sortIcon('title')}
                  </TableHead>
                  <TableHead {...table.sortProps('owner')}>
                    Owner {table.sortIcon('owner')}
                  </TableHead>
                  <TableHead {...table.sortProps('messages')} className="text-right">
                    Messages {table.sortIcon('messages')}
                  </TableHead>
                  <TableHead {...table.sortProps('updated')} className="text-right">
                    Last activity {table.sortIcon('updated')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.rows.map((c) => (
                  <TableRow key={c.thread_id}>
                    <TableCell>
                      <p className="max-w-md truncate font-medium">
                        {c.title || 'Untitled'}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {c.thread_id}
                      </p>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm">{c.name || '—'}</p>
                      <p className="text-xs text-muted-foreground">
                        {c.email}
                      </p>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {c.message_count}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatDateTime(c.updated_at)}
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4}>
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        {convos.rows.length === 0
                          ? 'No conversations yet.'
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