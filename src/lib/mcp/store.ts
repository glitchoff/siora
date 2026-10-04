import { create } from 'zustand'
import { toast } from 'sonner'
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
  /** Optimistic mirror of DB `isEnabled`, toggled in the composer. */
  activeServers: Record<string, boolean>
  /** Unsaved toggles, flushed as one batch when the popover closes. */
  pending: Record<string, boolean>
  loaded: boolean
  error: string | null
  /** Server ids currently busy (connecting / authorising / verifying). */
  busy: Record<string, boolean>
  /** Transient flags from the OAuth callback redirect. */
  oauthNotice: { status: 'success' | 'error'; message?: string } | null

  refresh: () => Promise<void>
  setServers: (servers: McpServerInfo[]) => void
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
  update: (id: string, input: {
    name?: string
    url?: string
    transportType?: ServerTransportType
    authType?: ServerAuthType
    isEnabled?: boolean
  }) => Promise<void>
  /** Optimistic toggle (local-only, no network). Persisted on flush(). */
  toggleServer: (id: string) => void
  /** Send all pending toggles as one batch; revert locally on failure. */
  flush: () => Promise<void>
  updateServersBatch: (updates: Record<string, boolean>) => Promise<boolean>
  remove: (id: string) => Promise<void>
  startOauth: (id: string) => Promise<string | null>
  disconnectOauth: (id: string) => Promise<void>
  setOauthNotice: (notice: McpState['oauthNotice']) => void
}

export const useMcpStore = create<McpState>()((set, get) => ({
  servers: [],
  activeServers: {},
  pending: {},
  loaded: false,
  error: null,
  busy: {},
  oauthNotice: null,

  async refresh() {
    try {
      const res = await fetch('/api/mcp/servers')
      if (!res.ok) throw new Error('Failed to load servers')
      const data = (await res.json()) as { servers: McpServerInfo[] }
      get().setServers(data.servers)
      set({ loaded: true, error: null })
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to load servers' })
    }
  },

  setServers(servers) {
    set(state => {
      const nextActive = { ...state.activeServers }
      for (const s of servers) {
        if (nextActive[s.id] === undefined) nextActive[s.id] = s.isEnabled
      }
      return { servers, activeServers: nextActive }
    })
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
      activeServers: { ...get().activeServers, [id]: enabled },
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

  async update(id, input) {
    set(s => ({ busy: { ...s.busy, [id]: true } }))
    try {
      const res = await fetch(`/api/mcp/servers/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      })
      if (!res.ok) {
        await get().refresh()
        throw new Error('Failed to update')
      }
      set(state => ({
        servers: state.servers.map(s =>
          s.id === id
            ? {
                ...s,
                ...(input.name !== undefined ? { name: input.name } : {}),
                ...(input.url !== undefined ? { url: input.url } : {}),
                ...(input.transportType !== undefined ? { transportType: input.transportType } : {}),
                ...(input.authType !== undefined ? { authType: input.authType } : {}),
                ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
              }
            : s,
        ),
      }))
    } finally {
      set(s => ({ busy: { ...s.busy, [id]: false } }))
    }
  },

  // Local-only toggle: flip the switch instantly, accumulate the change, and
  // persist everything as ONE batch when the popover closes (flush). No network
  // per click, so there's no momentary flip-back.
  toggleServer(id) {
    const next = !get().activeServers[id]
    set(state => ({
      activeServers: { ...state.activeServers, [id]: next },
      pending: { ...state.pending, [id]: next },
    }))
  },

  async flush() {
    const pending = get().pending
    if (!pending || Object.keys(pending).length === 0) return
    let ok = false
    try {
      await get().updateServersBatch(pending)
      ok = true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update connections')
    }
    if (ok) {
      const entries = Object.entries(pending)
      const enabled = entries.filter(([, v]) => v).length
      const disabled = entries.length - enabled
      const plural = (n: number) => (n === 1 ? 'connection' : 'connections')
      if (enabled > 0 && disabled === 0) toast.success(`${enabled} ${plural(enabled)} enabled`)
      else if (disabled > 0 && enabled === 0) toast.success(`${disabled} ${plural(disabled)} disabled`)
      else toast.success(`${enabled} enabled, ${disabled} disabled`)
      set(state => ({
        servers: state.servers.map(s =>
          pending[s.id] !== undefined ? { ...s, isEnabled: pending[s.id] } : s,
        ),
        pending: {},
      }))
    } else {
      // Revert every pending flip to the server's persisted value.
      toast.error('Failed to update connections')
      set(state => {
        const active = { ...state.activeServers }
        for (const s of state.servers) {
          if (pending[s.id] !== undefined) active[s.id] = s.isEnabled
        }
        return { activeServers: active, pending: {} }
      })
    }
  },

  async updateServersBatch(updates) {
    const payload = Object.entries(updates).map(([id, isEnabled]) => ({ id, isEnabled }))
    const res = await fetch('/api/mcp/servers/batch', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ updates: payload }),
    })
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null
      throw new Error(body?.error ?? `Batch update failed (HTTP ${res.status})`)
    }
    return true
  },

  async remove(id) {
    set(s => ({ busy: { ...s.busy, [id]: true } }))
    try {
      const res = await fetch(`/api/mcp/servers/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Failed to disconnect')
      set(state => {
        const active = { ...state.activeServers }
        delete active[id]
        return { servers: state.servers.filter(s => s.id !== id), activeServers: active }
      })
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