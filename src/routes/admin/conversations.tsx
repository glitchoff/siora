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
import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { matchesSearch, consumeNdjson, useAdminStore } from '#/lib/admin-store'
import {
  Loading,
  PageHeader,
  PageShell,
  Panel,
  SearchInput,
  formatDateTime,
} from './-_components'

export const Route = createFileRoute('/admin/conversations')({
  component: AdminConversations,
})

function AdminConversations() {
  const convos = useAdminStore((s) => s.conversations)
  const search = useAdminStore((s) => s.conversationSearch)
  const setSearch = useAdminStore((s) => s.setConversationSearch)

  useEffect(() => {
    const ac = new AbortController()
    void consumeNdjson<import('#/lib/admin-queries').AdminConversation>(
      '/api/admin/conversations',
      'conversations',
      ac.signal,
    )
    return () => ac.abort()
  }, [])

  const filtered = convos.rows.filter((c) =>
    matchesSearch(search, c.title, c.name, c.email),
  )

  return (
    <PageShell>
      <PageHeader
        title="Conversations"
        subtitle="Most recently active threads. Message contents are not shown."
      />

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
                  <TableHead>Thread</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead className="text-right">Messages</TableHead>
                  <TableHead className="text-right">Last activity</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((c) => (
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