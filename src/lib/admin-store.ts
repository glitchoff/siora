/**
 * Admin state.
 *
 * Two kinds of thing live here, and the split is deliberate:
 *
 *  1. STREAMED ROWS. The admin tables read NDJSON from the admin API routes, so
 *     rows arrive a chunk at a time. They land here and the table renders
 *     whatever has arrived — that is the whole point of streaming: the first 100
 *     rows paint without waiting for all 500.
 *
 *  2. UI STATE (search text). Shared across tabs, so a search you typed on Users
 *     is still there when you come back.
 *
 * Stats are NOT here: they are a single row from a non-streaming endpoint and
 * belong to the route loader, not to a store that outlives the route.
 */
import { useMemo } from 'react'
import { create } from 'zustand'
import { useTestFilter } from '#/lib/admin-test-filter'

/**
 * Drop rows whose owner email is on the hidden list.
 *
 * Delegates to the store so the rule exists once. Never mutates the store — see
 * `useVisibleRows` for why rows must not be deleted at insert time.
 */
function withoutHidden<T extends { email?: string | null }>(rows: T[]): T[] {
  return useTestFilter.getState().filterRows(rows)
}

export interface StreamState<T> {
  rows: T[]
  /** Rows received so far. The table shows these immediately. */
  count: number
  loading: boolean
  done: boolean
  error: string | null
  /** Monotonic per stream — lets the UI discard a stale stream's late chunks. */
  runId: number
}

const emptyStream = <T,>(): StreamState<T> => ({
  rows: [],
  count: 0,
  loading: false,
  done: false,
  error: null,
  runId: 0,
})

type TableKey = 'users' | 'subscriptions' | 'conversations'

interface AdminState {
  users: StreamState<import('#/lib/admin-queries').AdminUser>
  subscriptions: StreamState<import('#/lib/admin-queries').AdminSubscription>
  conversations: StreamState<import('#/lib/admin-queries').AdminConversation>

  /** Shared by the Users and Subscriptions tabs. */
  search: string
  setSearch: (search: string) => void
  conversationSearch: string
  setConversationSearch: (search: string) => void

  /** Clear a table and bump runId; called when a stream starts. */
  begin: (key: TableKey) => void
  /** Append one chunk; ignored if `runId` is stale. */
  append: <T>(key: TableKey, runId: number, rows: T[]) => void
  /** Mark a stream finished; ignored if `runId` is stale. */
  finish: (key: TableKey, runId: number) => void
  fail: (key: TableKey, runId: number, error: string) => void
}

export const useAdminStore = create<AdminState>((set) => ({
  users: emptyStream(),
  subscriptions: emptyStream(),
  conversations: emptyStream(),

  search: '',
  setSearch: (search) => set({ search }),
  conversationSearch: '',
  setConversationSearch: (conversationSearch) =>
    set({ conversationSearch }),

  // Each mutation checks runId first: a search change bumps the id, so chunks
  // still in flight from the previous stream are dropped instead of appearing in
  // the new (cleared) table.
  begin: (key) =>
    set((s) => {
      const current = s[key] as StreamState<unknown>
      const runId = current.runId + 1
      return {
        [key]: {
          ...current,
          rows: [],
          count: 0,
          loading: true,
          done: false,
          error: null,
          runId,
        },
      } as Partial<AdminState>
    }),

  append: (key, runId, rows) =>
    set((s) => {
      const current = s[key] as StreamState<unknown>
      if (current.runId !== runId) return {}
      return {
        [key]: {
          ...current,
          rows: [...current.rows, ...(rows as unknown[])],
          count: current.count + rows.length,
        },
      } as Partial<AdminState>
    }),

  finish: (key, runId) =>
    set((s) => {
      const current = s[key] as StreamState<unknown>
      if (current.runId !== runId) return {}
      return {
        [key]: { ...current, loading: false, done: true },
      } as Partial<AdminState>
    }),

  fail: (key, runId, error) =>
    set((s) => {
      const current = s[key] as StreamState<unknown>
      if (current.runId !== runId) return {}
      return {
        [key]: { ...current, loading: false, done: true, error },
      } as Partial<AdminState>
    }),
}))

/**
 * Read-time hide filter.
 *
 * Rows are NEVER removed from the store — only from what a page renders. That
 * matters for the toggle: deleting at insert time meant switching the filter
 * back off could not restore rows, because they no longer existed in memory.
 * Filtering on read makes the switch instant in both directions.
 *
 * Consumers call this with the store's rows and render the result.
 */
export function useVisibleRows<T extends { email?: string | null }>(
  rows: T[],
): T[] {
  const enabled = useTestFilter((s) => s.enabled)
  const accounts = useTestFilter((s) => s.accounts)
  return useMemo(() => withoutHidden(rows), [rows, enabled, accounts])
}

/**
 * Read an NDJSON admin response into the store, chunk by chunk.
 *
 * Runs in the BROWSER (this app is SPA), so the session cookie rides along
 * automatically and the API route does the real auth check. Each `chunk` line
 * appends immediately, which is what makes rows appear progressively.
 */
export async function consumeNdjson<T>(
  url: string,
  key: TableKey,
  signal?: AbortSignal,
): Promise<void> {
  useAdminStore.getState().begin(key)
  const runId = useAdminStore.getState()[key].runId

  try {
    const res = await fetch(url, {
      signal,
      headers: { Accept: 'application/x-ndjson' },
    })

    if (!res.ok || !res.body) {
      useAdminStore
        .getState()
        .fail(key, runId, `Failed to load (${res.status})`)
      return
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      // NDJSON frames can split across reads, so consume only complete lines and
      // carry the trailing partial into the next iteration.
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        if (!line.trim()) continue
        let msg: { type: string; rows?: T[]; error?: string }
        try {
          msg = JSON.parse(line)
        } catch {
          continue
        }
        if (msg.type === 'chunk' && msg.rows?.length) {
          useAdminStore.getState().append(key, runId, msg.rows)
        } else if (msg.type === 'error') {
          useAdminStore
            .getState()
            .fail(key, runId, msg.error ?? 'Stream failed')
          return
        }
      }
    }

    useAdminStore.getState().finish(key, runId)
  } catch (err) {
    // An abort is a normal outcome (search changed, or unmounted) — don't surface it.
    if (err instanceof DOMException && err.name === 'AbortError') return
    useAdminStore
      .getState()
      .fail(key, runId, err instanceof Error ? err.message : 'Stream failed')
  }
}

/**
 * Case-insensitive substring match over a set of fields.
 *
 * Plain on purpose: it runs over a few hundred already-received rows on each
 * keystroke, so a debounce or an index would cost more than it saves.
 */
export function matchesSearch(
  search: string,
  ...fields: (string | null)[]
): boolean {
  const q = search.trim().toLowerCase()
  if (!q) return true
  return fields.some((f) => (f ?? '').toLowerCase().includes(q))
}