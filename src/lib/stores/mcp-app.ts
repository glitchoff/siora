import { create } from 'zustand'

/**
 * MCP App resource store — client-side cache for `ui://` app HTML.
 *
 * The AI SDK's best practice is to cache app resources by `resourceUri` so
 * repeated tool calls on the same app don't refetch identical HTML. Every app
 * part in the transcript shares this one store, so scrolling back through a
 * thread (or a second call to the same app) reuses the already-loaded HTML.
 *
 * Lazy init is preserved: nothing is fetched until a part with app metadata
 * actually mounts and asks for its resource. The server side is the same story
 * — `load_mcp_tool` connects a connector only when the model asks for it, and
 * each request re-inits per request (serverless), so there is no shared client
 * to keep warm here.
 */

export interface McpAppResourceEntry {
  /** Resolved resource: HTML plus the rendering meta (csp, permissions). */
  resource: unknown
  /** In-flight fetch, so concurrent mounts of the same app share one request. */
  promise?: Promise<unknown>
  error?: string
}

interface McpAppState {
  /** Keyed by `${serverId}:${resourceUri}`. */
  entries: Record<string, McpAppResourceEntry>
  /**
   * Loads an app resource through the host proxy route, de-duplicating
   * concurrent requests for the same resource. Rejects on failure so the
   * renderer's own error path runs.
   */
  loadResource: (serverId: string, resourceUri: string) => Promise<unknown>
  /** Drops a cached resource (e.g. on connector disconnect). */
  invalidate: (serverId: string, resourceUri?: string) => void
}

const keyOf = (serverId: string, resourceUri: string) => `${serverId}:${resourceUri}`

/**
 * Cap on cached app resources. An app's HTML is typically a few KB, so this is
 * generous; the bound exists so a long session touching many `ui://` resources
 * cannot grow the store without limit. Oldest insertion is evicted first, which
 * matches the access pattern (a re-opened app is recent, not old).
 */
const MAX_ENTRIES = 32

function evict(entries: Record<string, McpAppResourceEntry>) {
  const keys = Object.keys(entries)
  if (keys.length <= MAX_ENTRIES) return entries
  // Never evict an in-flight request — its promise would be orphaned.
  const evictable = keys.filter((k) => !entries[k]?.promise)
  const overflow = keys.length - MAX_ENTRIES
  if (overflow <= 0 || evictable.length === 0) return entries
  const next = { ...entries }
  for (const key of evictable.slice(0, overflow)) delete next[key]
  return next
}

export const useMcpAppStore = create<McpAppState>((set, get) => ({
  entries: {},

  loadResource: async (serverId, resourceUri) => {
    const key = keyOf(serverId, resourceUri)
    const existing = get().entries[key]
    if (existing?.resource) return existing.resource
    if (existing?.promise) return existing.promise

    const promise = (async () => {
      const response = await fetch('/api/mcp/app-resource', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serverId, uri: resourceUri }),
      })
      if (!response.ok) throw new Error('Failed to load MCP App resource')
      const resource = await response.json()
      set((state) => ({
        entries: evict({
          ...state.entries,
          [key]: { resource },
        }),
      }))
      return resource
    })()

    // Keep the in-flight promise in the store so a second mount of the same app
    // during load joins it rather than firing a second request.
    set((state) => ({ entries: { ...state.entries, [key]: { resource: undefined, promise } } }))

    try {
      return await promise
    } catch (error) {
      // Drop the failed entry so a later mount can retry.
      set((state) => {
        const entries = { ...state.entries }
        delete entries[key]
        return { entries }
      })
      throw error
    }
  },

  invalidate: (serverId, resourceUri) => {
    set((state) => {
      const entries = { ...state.entries }
      if (resourceUri) {
        delete entries[keyOf(serverId, resourceUri)]
      } else {
        for (const key of Object.keys(entries)) {
          if (key.startsWith(`${serverId}:`)) delete entries[key]
        }
      }
      return { entries }
    })
  },
}))