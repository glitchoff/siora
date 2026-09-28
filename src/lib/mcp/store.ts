import { create } from 'zustand'
import type { ServerAuthType, ServerTransportType } from '#/lib/db/mcp-servers.ts'

export interface McpServerInfo {
  id: string
  catalogId: string | null
  name: string
  transportType: ServerTransportType
  url: string
  authType: ServerAuthType
  isEnabled: boolean
  disabledTools: string[]
  lastTestedAt: string | null
  lastError: string | null
  negotiatedProtocolVersion: string | null
  sessionDependence: 'stateless' | 'session-stateful' | 'unknown' | null
  oauthConnected?: boolean
}

interface McpState {
  servers: McpServerInfo[]
  loaded: boolean
  error: string | null
  /** Server ids currently busy (connecting / authorising / verifying). */
  busy: Record<string, boolean>
  /** Transient flags from the OAuth callback redirect. */
  oauthNotice: { status: 'success' | 'error'; message?: string } | null

  refresh: () => Promise<void>
  connect: (
    input: {
      name: string
      url: string
      transportType: ServerTransportType
      authType: ServerAuthType
      catalogId?: string | null
      apiKey?: string
      headerName?: string
    },
  ) => Promise<McpServerInfo | null>
  toggle: (id: string, enabled: boolean) => Promise<void>
  remove: (id: string) => Promise<void>
  startOauth: (id: string) => Promise<string | null>
  disconnectOauth: (id: string) => Promise<void>
  setOauthNotice: (notice: McpState['oauthNotice']) => void
}

export const useMcpStore = create<McpState>()((set, get) => ({
  servers: [],
  loaded: false,
  error: null,
  busy: {},
  oauthNotice: null,

  async refresh() {
    try {
      const res = await fetch('/api/mcp/servers')
      if (!res.ok) throw new Error('Failed to load servers')
      const data = (await res.json()) as { servers: McpServerInfo[] }
      set({ servers: data.servers, loaded: true, error: null })
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to load servers' })
    }
  },

  async connect(input) {
    const mark = (id: string, busy: boolean) =>
      set(s => ({ busy: { ...s.busy, [id]: busy } }))

    // Optimistic id is the catalogId (or url for custom); we don't know the row
    // id until the POST returns, so key the busy state on that too.
    const optimisticId = input.catalogId ?? input.url
    mark(optimisticId, true)
    try {
      const res = await fetch('/api/mcp/servers', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error((data as { error?: string }).error ?? 'Failed to connect')
      }
      await get().refresh()
      return (data as { server: McpServerInfo }).server
    } finally {
      mark(optimisticId, false)
    }
  },

  async toggle(id, enabled) {
    set({
      servers: get().servers.map(s => (s.id === id ? { ...s, isEnabled: enabled } : s)),
      busy: { ...get().busy, [id]: true },
    })
    try {
      const res = await fetch(`/api/mcp/servers/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ isEnabled: enabled }),
      })
      if (!res.ok) {
        await get().refresh()
        throw new Error('Failed to update')
      }
    } finally {
      set(s => ({ busy: { ...s.busy, [id]: false } }))
    }
  },

  async remove(id) {
    set(s => ({ busy: { ...s.busy, [id]: true } }))
    try {
      const res = await fetch(`/api/mcp/servers/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Failed to disconnect')
      set({ servers: get().servers.filter(s => s.id !== id) })
    } finally {
      set(s => ({ busy: { ...s.busy, [id]: false } }))
    }
  },

  async startOauth(id) {
    set(s => ({ busy: { ...s.busy, [id]: true } }))
    try {
      const res = await fetch(`/api/mcp/servers/${id}/oauth/start`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error((data as { error?: string }).error ?? 'OAuth failed')
      return (data as { authorizationUrl?: string }).authorizationUrl ?? null
    } finally {
      set(s => ({ busy: { ...s.busy, [id]: false } }))
    }
  },

  async disconnectOauth(id) {
    set(s => ({ busy: { ...s.busy, [id]: true } }))
    try {
      const res = await fetch(`/api/mcp/servers/${id}/oauth/disconnect`, { method: 'POST' })
      if (!res.ok) throw new Error('Failed to disconnect')
      await get().refresh()
    } finally {
      set(s => ({ busy: { ...s.busy, [id]: false } }))
    }
  },

  setOauthNotice(notice) {
    set({ oauthNotice: notice })
  },
}))