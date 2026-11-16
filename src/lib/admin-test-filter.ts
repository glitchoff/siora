/**
 * Test-account filter — UI only, persisted to localStorage.
 *
 * Hides rows whose email is in the list. Does not touch the API or any
 * server-computed total, so Overview counters and Usage chart buckets still
 * include these accounts. Only row lists are filtered.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface TestFilterState {
  enabled: boolean
  accounts: string[]
  toggle: () => void
  add: (email: string) => void
  remove: (email: string) => void
  /** True when this email should be hidden. */
  isHidden: (email?: string | null) => boolean
}

export const useTestFilter = create<TestFilterState>()(
  persist(
    (set, get) => ({
      enabled: true,
      accounts: [],
      toggle: () => set((s) => ({ enabled: !s.enabled })),
      add: (email) =>
        set((s) => {
          const e = email.trim().toLowerCase()
          if (!e || s.accounts.includes(e)) return s
          return { accounts: [...s.accounts, e] }
        }),
      remove: (email) =>
        set((s) => ({ accounts: s.accounts.filter((a) => a !== email) })),
      isHidden: (email) => {
        if (!get().enabled || !email) return false
        return get().accounts.includes(email.trim().toLowerCase())
      },
    }),
    { name: 'siora-admin-test-filter' },
  ),
)
