import { create } from 'zustand'
import type { McpServerInfo } from '#/lib/mcp/store'

export interface User {
  id: string
  name: string
  email: string
  emailVerified: boolean
  image?: string | null
  anon?: boolean
  createdAt: string | Date
  updatedAt: string | Date
}

interface UserState {
  user: User | null
  loading: boolean
  error: string | null
  setUser: (user: User | null) => void
}

export const useUserStore = create<UserState>((set) => ({
  user: null,
  loading: true,
  error: null,
  setUser: (user) => set({ user, loading: false, error: null }),
}))

let started = false

function anonUser() {
  const now = new Date().toISOString()
  return {
    id: 'demo',
    name: 'User',
    email: 'anon@sioralabs.com',
    emailVerified: true,
    anon: true,
    createdAt: now,
    updatedAt: now,
  } satisfies User
}

export async function fetchUser(attempt = 1) {
  try {
    const res = await fetch('/api/me')

    if (res.status === 401) {
      const data = (await res.json().catch(() => ({}))) as { anon?: boolean }
      if (data.anon) {
        useUserStore.setState({ user: anonUser(), loading: false, error: null })
        return
      }
    }

    if (!res.ok) throw new Error('Failed to fetch user session')

    const data = (await res.json()) as { user: User; mcp?: { servers: McpServerInfo[] } }
    useUserStore.setState({ user: data.user, loading: false, error: null })

    // Seed the MCP store from the same request, so connected apps are already
    // populated without the MCP store making its own /api/mcp/servers call.
    if (!data.user.anon && data.mcp?.servers) {
      const { useMcpStore } = await import('#/lib/mcp/store')
      useMcpStore.getState().setServers(data.mcp.servers)
    }
  } catch (err) {
    if (attempt < 3) {
      setTimeout(() => fetchUser(attempt + 1), attempt * 300)
      return
    }
    useUserStore.setState({
      user: anonUser(),
      loading: false,
      error: err instanceof Error ? err.message : 'Error syncing session',
    })
  }
}

if (typeof window !== 'undefined' && !started) {
  started = true
  void fetchUser()
}

export function useUser() {
  const user = useUserStore((s) => s.user)
  const loading = useUserStore((s) => s.loading)
  const error = useUserStore((s) => s.error)
  return { user, loading, error }
}

export interface FeatureLimitEntry {
  used: number
  limit: number
  allowed: boolean
}

/**
 * Daily feature/category limits — not enforced in this port (no billing).
 * Returns an empty map so the model selector treats every model as available.
 */
export function useFeatureLimits(): Record<string, FeatureLimitEntry> {
  return {}
}

/** Mirror server-reported feature usage into the user store (no-op stub). */
export function updateFeatureUsage(
  _feature: string,
  _usage: { used: number; limit: number; allowed: boolean },
): void {
  // Not enforced in this port (no billing).
}
