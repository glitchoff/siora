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

export interface UserBillingPlan {
  plan: string
  status: string
  cancelAtPeriodEnd: boolean
  currentPeriodEnd: string | null
}

export interface UserBilling {
  credits: number
  plan: UserBillingPlan | null
}

interface UserState {
  user: User | null
  /** Today's per-feature usage counts (feature → count). */
  featureUsage: Record<string, number>
  billing: UserBilling | null
  loading: boolean
  error: string | null
  setUser: (user: User | null, featureUsage?: Record<string, number>, billing?: UserBilling | null) => void
}

export const useUserStore = create<UserState>((set) => ({
  user: null,
  featureUsage: {},
  billing: null,
  loading: true,
  error: null,
  setUser: (user, featureUsage = {}, billing = null) =>
    set({ user, featureUsage, billing, loading: false, error: null }),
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

    const data = (await res.json()) as {
      user: User
      featureUsage?: Record<string, number>
      mcp?: { servers: McpServerInfo[] }
      billing?: UserBilling | null
    }
    useUserStore.getState().setUser(data.user, data.featureUsage ?? {}, data.billing ?? null)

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

/** The user's billing info (credit balance + active plan), or null. */
export function useBilling() {
  return useUserStore((s) => s.billing)
}

export interface FeatureLimitEntry {
  used: number
  limit: number
  allowed: boolean
}

/**
 * Today's per-feature usage counts (feature → count). Tracking only — no
 * limits are enforced in this port. Falls back to {} for anon users.
 */
export function useFeatureUsage(): Record<string, number> {
  return useUserStore((s) => s.featureUsage)
}

/**
 * Today's per-feature usage as {used, limit: -1, allowed: true} entries — no
 * limits are enforced (limit -1 = unlimited), so every feature is available.
 * Kept for call sites that render a limit shape; tracking comes from
 * `useFeatureUsage`.
 */
export function useFeatureLimits(): Record<string, FeatureLimitEntry> {
  const usage = useUserStore((s) => s.featureUsage)
  return Object.fromEntries(
    Object.entries(usage).map(([feature, used]) => [
      feature,
      { used, limit: -1, allowed: true },
    ]),
  )
}

/** Mirror server-reported usage into the user store (tracking only). */
export function updateFeatureUsage(
  feature: string,
  usage: { used: number; limit?: number; allowed?: boolean },
): void {
  const { featureUsage, user } = useUserStore.getState()
  if (!user?.id) return
  useUserStore.setState({
    featureUsage: { ...featureUsage, [feature]: usage.used },
  })
}
