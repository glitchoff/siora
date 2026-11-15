import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { useMemo } from 'react'
import type { McpServerInfo } from '#/lib/mcp/store'
import type { SioraModel } from '#/lib/ai/model'
import type { AvatarMode } from '#/lib/avatar-storage'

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
  /** The user's enabled agents (≤5) — drives the composer roster. */
  enabledAgents: string[]
  /** Recently-used agent ids, for the /agents "recent" row. */
  recentAgents: string[]
  /** True once the user's agents have been hydrated (from /api/me). */
  agentsLoaded: boolean
  /**
   * The user's registered BYOK models, seeded by /api/me so the model picker
   * can name one on first paint. A separate request resolved too late and the
   * picker had already fallen back to the default model.
   */
  byokModels: SioraModel[]
  /**
   * ISO-3166 alpha-2 detected from the connection at the edge. Used to pre-fill
   * agent setup forms (the "detect automatically" country option).
   */
  country: string | null
  /**
   * The avatar override (settings → Privacy), mirrored from storage so the
   * header, the settings preview and anything else that shows a face read one
   * value instead of each re-reading localStorage/IndexedDB on its own.
   *
   * `avatarBlobUrl` is an object URL for a device-local image. It is created
   * here but owned by whoever created it: `setAvatar` replaces it without
   * revoking, so a caller that swaps in a new blob URL must revoke the old one
   * itself. Persistence stays in `avatar-storage.ts`.
   */
  avatarMode: AvatarMode
  avatarUrl: string | null
  avatarBlobUrl: string | null
  loading: boolean
  error: string | null
  setUser: (user: User | null, featureUsage?: Record<string, number>, billing?: UserBilling | null) => void
  setAvatar: (next: { mode: AvatarMode; url?: string | null; blobUrl?: string | null }) => void
  /**
   * Patch the cached user in place after a profile write (name, image).
   *
   * The greeting reads `user.name`, so a rename has to land in the store or the
   * new-chat page keeps saying the old name until a reload. Patching avoids a
   * full `/api/me` round-trip just to change one string.
   */
  patchUser: (patch: Partial<User>) => void
  /** Replace the enabled set (e.g. after a toggle). Cleared for anon. */
  setAgents: (enabled: string[], recent?: string[]) => void
  /** Replace the BYOK model list (after adding or removing one). */
  setByokModels: (models: SioraModel[]) => void
  setCountry: (country: string | null) => void
}

export const useUserStore = create<UserState>((set) => ({
  user: null,
  featureUsage: {},
  billing: null,
  enabledAgents: [],
  recentAgents: [],
  agentsLoaded: false,
  byokModels: [],
  country: null,
  avatarMode: 'default',
  avatarUrl: null,
  avatarBlobUrl: null,
  loading: true,
  error: null,
  setUser: (user, featureUsage = {}, billing = null) =>
    set({ user, featureUsage, billing, loading: false, error: null }),
  setAvatar: ({ mode, url = null, blobUrl = null }) =>
    set({ avatarMode: mode, avatarUrl: url, avatarBlobUrl: blobUrl }),
  patchUser: (patch) =>
    set((s) => (s.user ? { user: { ...s.user, ...patch } } : s)),
  setAgents: (enabled, recent) => set({ enabledAgents: enabled, recentAgents: recent ?? [], agentsLoaded: true }),
  setByokModels: (models) => set({ byokModels: models }),
  setCountry: (country) => set({ country }),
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
        useUserStore.getState().setAgents([], [])
        useUserStore.getState().setByokModels([])
        return
      }
    }

    if (!res.ok) throw new Error('Failed to fetch user session')

    const data = (await res.json()) as {
      user: User
      featureUsage?: Record<string, number>
      mcp?: { servers: McpServerInfo[] }
      agents?: { enabled?: string[]; recent?: string[] }
      billing?: UserBilling | null
      byokModels?: SioraModel[]
      /** ISO-3166 alpha-2 detected at the edge; null locally. */
      country?: string | null
    }
    useUserStore.getState().setUser(data.user, data.featureUsage ?? {}, data.billing ?? null)
    useUserStore.getState().setAgents(data.agents?.enabled ?? [], data.agents?.recent ?? [])
    useUserStore.getState().setByokModels(data.byokModels ?? [])
    // Detected from the connection at the edge; null locally and in tests.
    useUserStore.getState().setCountry(data.country ?? null)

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
    useUserStore.getState().setAgents([], [])
  }
}

if (typeof window !== 'undefined' && !started) {
  started = true
  void fetchUser()
  void hydrateAvatarFromStorage()
}

/**
 * Load the avatar override from storage into the store.
 *
 * Client-only: IndexedDB and `localStorage` are both absent during SSR, and
 * `readAvatarSettings` already tolerates a missing `localStorage`. A failure
 * here is not worth surfacing — the account default still renders.
 */
export async function hydrateAvatarFromStorage(): Promise<void> {
  if (typeof window === 'undefined') return
  const { readAvatarSettings, readLocalAvatar } = await import('#/lib/avatar-storage')
  const settings = readAvatarSettings()
  if (settings.mode === 'local') {
    const blob = await readLocalAvatar()
    if (blob) {
      useUserStore.getState().setAvatar({
        mode: 'local',
        url: null,
        blobUrl: URL.createObjectURL(blob),
      })
      return
    }
    // Mode says local but the blob is gone (cleared storage, another profile).
    // Fall back rather than leaving the header pointing at nothing.
  }
  useUserStore.getState().setAvatar({ mode: settings.mode, url: settings.url, blobUrl: null })
}

export function useUser() {
  // Select all three slices through a single `useShallow` so the returned
  // object is reference-stable until a slice actually changes. `useUser()` is
  // consumed directly by `useEffect` dep arrays across the app (e.g.
  // ChatToolsPopover's MCP-refresh effect); a fresh object every render makes
  // the dep change every render → setState-in-effect → React error #185.
  return useUserStore(
    useShallow((s) => ({ user: s.user, loading: s.loading, error: s.error })),
  )
}

/** The user's enabled agent ids (≤5) + recent, and a toggle action. */
export function useAgents() {
  const user = useUserStore((s) => s.user)
  const recent = useUserStore((s) => s.recentAgents)

  async function toggleAgent(
    modeId: string,
    on: boolean,
  ): Promise<{ ok: boolean; error?: string }> {
    if (!user || user.anon) return { ok: false, error: 'Sign in to manage agents.' }
    const res = await fetch('/api/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modeId, enabled: on }),
    })
    const data = (await res.json().catch(() => ({}))) as { enabled?: string[]; error?: string }
    if (!res.ok) return { ok: false, error: data.error ?? 'Could not update agent.' }
    useUserStore.getState().setAgents(data.enabled ?? [], recent)
    return { ok: true }
  }

  // Stable object reference (useShallow) so callers that place this in effect
  // or memo dep arrays don't churn every render (error #185).
  return useUserStore(
    useShallow((s) => ({
      enabled: s.enabledAgents,
      recent: s.recentAgents,
      toggleAgent,
      isAnon: !s.user || s.user.anon,
      agentsLoaded: s.agentsLoaded,
    })),
  )
}

/** The user's billing info (credit balance + active plan), or null. */
export function useBilling() {
  return useUserStore((s) => s.billing)
}

/**
 * Rename the signed-in user.
 *
 * Writes through `/api/user/profile` and patches the store on success, so the
 * new-chat greeting ("Still pulling at that thread, <name>?") updates the moment
 * the request resolves instead of waiting for the next `/api/me`.
 *
 * Mirrors `useAgents().toggleAgent`: returns `{ ok, error }` rather than
 * throwing, so callers can show an inline message instead of a crash.
 */
export async function updateUserName(name: string): Promise<{ ok: boolean; error?: string }> {
  const { user } = useUserStore.getState()
  if (!user || user.anon) return { ok: false, error: 'Sign in to change your name.' }

  const res = await fetch('/api/user/profile', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  const data = (await res.json().catch(() => ({}))) as { user?: User; error?: string }
  if (!res.ok || !data.user) {
    return { ok: false, error: data.error ?? 'Could not update your name.' }
  }
  useUserStore.getState().patchUser(data.user)
  return { ok: true }
}

/**
 * Set or clear the account's avatar image URL.
 *
 * `null` clears it, which is what "Default" and "Hide my photo" both mean at the
 * server: the override is a client-side choice, so the stored copy should not
 * linger and reappear on another device. Mirrors `updateUserName` — returns
 * `{ ok, error }`, never throws.
 */
export async function updateUserImage(image: string | null): Promise<{ ok: boolean; error?: string }> {
  const { user } = useUserStore.getState()
  if (!user || user.anon) return { ok: false, error: 'Sign in to change your picture.' }

  const res = await fetch('/api/user/profile', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image }),
  })
  const data = (await res.json().catch(() => ({}))) as { user?: User; error?: string }
  if (!res.ok || !data.user) {
    return { ok: false, error: data.error ?? 'Could not update your picture.' }
  }
  useUserStore.getState().patchUser(data.user)
  return { ok: true }
}

/**
 * Whether the viewer has an active Pro *subscription*.
 *
 * Distinct from model access. A positive credit balance also unlocks Pro
 * models (see `getUserTier` on the server), but subscription-only features —
 * unlimited uploads, higher limits — must not unlock from a leftover balance.
 * Anything that costs infrastructure rather than tokens checks this.
 */
export function useIsSubscriber(): boolean {
  const plan = useUserStore((s) => s.billing?.plan)
  return !!plan && plan.status === 'active'
}

/**
 * Whether the viewer can reach Pro-tier models.
 *
 * Mirrors the server's `getUserTier`: an active subscription OR any positive
 * credit balance. Used by the model picker so the lock icons match what the
 * server will actually allow, instead of showing Pro models as locked to
 * someone who has the credits to run them.
 */
export function useCanUseProModels(): boolean {
  const plan = useUserStore((s) => s.billing?.plan)
  const credits = useUserStore((s) => s.billing?.credits ?? 0)
  return (!!plan && plan.status === 'active') || credits > 0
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
  // Memoize the derived object on the underlying `usage` slice so its
  // reference is stable between real usage changes. `useFeatureLimits()` is
  // consumed in `useCallback`/`useEffect` dep chains (ModelSelector); a fresh
  // object every render is the documented error-#185 trigger.
  return useMemo(() => {
    return Object.fromEntries(
      Object.entries(usage).map(([feature, used]) => [
        feature,
        { used, limit: -1, allowed: true },
      ]),
    )
  }, [usage])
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
