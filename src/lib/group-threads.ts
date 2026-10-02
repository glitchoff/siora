/**
 * Recency grouping shared by the sidebar thread list and the /chats page,
 * so both always bucket threads the same way.
 */
import type { ThreadListItem } from '#/lib/chat-api'

export type ThreadGroup = 'Pinned' | 'Today' | 'Yesterday' | 'Previous 7 days' | 'Older'

export const GROUP_ORDER: ThreadGroup[] = ['Pinned', 'Today', 'Yesterday', 'Previous 7 days', 'Older']

export function groupFor(iso: string): ThreadGroup {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return 'Older'
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const day = 24 * 60 * 60 * 1000
  if (then >= startOfToday) return 'Today'
  if (then >= startOfToday - day) return 'Yesterday'
  if (then >= startOfToday - 7 * day) return 'Previous 7 days'
  return 'Older'
}

export function groupThreads(threads: ThreadListItem[]): Array<{ label: ThreadGroup; items: ThreadListItem[] }> {
  const buckets = new Map<ThreadGroup, ThreadListItem[]>()
  for (const t of threads) {
    const g = t.pinned ? 'Pinned' : groupFor(t.updatedAt)
    const list = buckets.get(g)
    if (list) list.push(t)
    else buckets.set(g, [t])
  }
  return GROUP_ORDER.filter(g => buckets.has(g)).map(g => ({ label: g, items: buckets.get(g)! }))
}