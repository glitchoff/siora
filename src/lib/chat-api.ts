/**
 * Thread HTTP client.
 *
 * The zustand store owns *state*; this module owns the *wire*. Keeping the
 * fetch/normalize layer out of the store means the store reads as pure state
 * transitions, and the response shapes are normalized in exactly one place.
 *
 * Identity travels via the better-auth session cookie — no headers needed.
 */
import type { UIMessage } from 'ai'

export interface ThreadListItem {
  id: string
  title: string
  pinned: boolean
  updatedAt: string
}

export interface ThreadPayload {
  thread: {
    id: string
    title: string
    pinned: boolean
    metadata: Record<string, unknown> | null
    updatedAt: string | Date
  }
  messages?: UIMessage[]
}

/** Result of a thread GET: a payload, a definitive "missing", or a soft miss. */
export type ThreadFetchResult = ThreadPayload | 'not_found' | null

function headers(extra?: Record<string, string>): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...extra,
  }
}

/** Normalizes a raw thread row (timestamps arrive as ISO strings or Dates). */
export function toListItem(t: {
  id: string
  title: string
  pinned?: boolean | null
  updatedAt: string | Date
}): ThreadListItem {
  return {
    id: t.id,
    title: t.title,
    pinned: Boolean(t.pinned),
    updatedAt: new Date(t.updatedAt).toISOString(),
  }
}

export async function fetchThread(
  id: string,
  signal?: AbortSignal,
): Promise<ThreadFetchResult> {
  try {
    const res = await fetch(`/api/threads/${id}`, { signal, headers: headers() })
    if (res.status === 404 || res.status === 403) return 'not_found'
    if (!res.ok) return null
    return (await res.json()) as ThreadPayload
  } catch {
    // Aborts and network blips land here; the caller treats null as "retry
    // later" rather than an error state.
    return null
  }
}

export async function fetchThreads(opts: {
  limit: number
  offset: number
}): Promise<{ threads: ThreadListItem[]; hasMore: boolean }> {
  const res = await fetch(
    `/api/threads?limit=${opts.limit}&offset=${opts.offset}`,
    { headers: headers() },
  )
  if (!res.ok) throw new Error('Failed to fetch threads')
  const data = (await res.json()) as {
    threads?: {
      id: string
      title: string
      pinned?: boolean | null
      updatedAt: string | Date
    }[]
    hasMore?: boolean
  }
  return {
    threads: (data.threads ?? []).map(toListItem),
    hasMore: data.hasMore ?? false,
  }
}

export async function postThread(
  id: string,
  title?: string,
): Promise<ThreadListItem | null> {
  const res = await fetch('/api/threads', {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ id, title }),
  })
  if (!res.ok) return null
  const data = (await res.json()) as { thread?: Parameters<typeof toListItem>[0] }
  return data.thread ? toListItem(data.thread) : null
}

export async function patchThreadTitle(
  id: string,
  title: string,
): Promise<string | null> {
  const res = await fetch(`/api/threads/${id}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ title }),
  })
  if (!res.ok) return null
  const data = (await res.json()) as { thread?: { title?: string } }
  return data.thread?.title ?? title
}

export async function patchThreadPinned(id: string, pinned: boolean): Promise<boolean> {
  const res = await fetch(`/api/threads/${id}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify({ pinned }),
  })
  return res.ok
}

export async function fetchThreadPayload(
  id: string,
  signal?: AbortSignal,
): Promise<{ messages: UIMessage[]; title?: string; metadata?: Record<string, unknown> } | "not_found" | null> {
  try {
    const res = await fetch(`/api/threads/${id}/load`, { signal, headers: headers() })
    if (res.status === 404 || res.status === 403) return "not_found"
    if (!res.ok) return null
    return (await res.json()) as { messages: UIMessage[]; title?: string; metadata?: Record<string, unknown> }
  } catch {
    return null
  }
}

export async function createThread(
  id: string,
  title?: string,
): Promise<ThreadListItem | null> {
  const res = await fetch("/api/threads/create", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ id, title: title ?? "New Chat" }),
  })
  if (!res.ok) return null
  const data = (await res.json()) as { success?: boolean; thread?: Parameters<typeof toListItem>[0] }
  if (!data.success) return null
  return data.thread ? toListItem(data.thread) : null
}

export async function deleteThread(id: string): Promise<boolean> {
  const res = await fetch(`/api/threads/${id}`, {
    method: 'DELETE',
    headers: headers(),
  })
  return res.ok
}
