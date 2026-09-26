/**
 * In-memory message cache.
 *
 * A thread switch should feel instant, so the last-known messages for a thread
 * are kept in a module-level map: a cache hit paints immediately, and the
 * network response (whenever it lands) still overwrites it — the DB stays the
 * source of truth. Entries are evicted least-recently-used so a long session
 * can't grow without bound.
 */
import type { UIMessage } from 'ai'

export interface CachedThread {
  messages: UIMessage[]
  metadata: Record<string, unknown> | null
}

const MAX_ENTRIES = 20
const MAX_INPUT_ENTRIES = 50

export const messageCache = new Map<string, CachedThread>()

/**
 * Per-thread composer drafts, so navigating between chats (or landing on
 * `/c/$id` after a reload) doesn't throw away half-typed text. LRU-evicted
 * alongside the message cache.
 */
export const inputCache = new Map<string, string>()

export function cacheThread(
  id: string,
  messages: UIMessage[],
  metadata: Record<string, unknown> | null = null,
) {
  if (!id || messages.length === 0) return
  // Re-insert so the entry becomes the most recently used.
  messageCache.delete(id)
  messageCache.set(id, { messages, metadata })
  evictOldestIfNeeded()
}

export function getCachedThread(id: string): CachedThread | undefined {
  const hit = messageCache.get(id)
  if (!hit) return undefined
  // Refresh recency without re-inserting on every read storm.
  messageCache.delete(id)
  messageCache.set(id, hit)
  return hit
}

export function evictOldestIfNeeded() {
  while (messageCache.size > MAX_ENTRIES) {
    const oldest = messageCache.keys().next()
    if (oldest.done) break
    messageCache.delete(oldest.value)
  }
  while (inputCache.size > MAX_INPUT_ENTRIES) {
    const oldest = inputCache.keys().next()
    if (oldest.done) break
    inputCache.delete(oldest.value)
  }
}

export function clearMessageCache(id?: string) {
  if (id) {
    messageCache.delete(id)
    inputCache.delete(id)
  } else {
    messageCache.clear()
    inputCache.clear()
  }
}
