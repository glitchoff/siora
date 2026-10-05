import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface SidebarState {
  open: boolean
  setOpen: (open: boolean) => void
  toggle: () => void
}

/**
 * Persisted sidebar open/collapsed state. Survives reloads via localStorage
 * (zustand `persist` middleware), so the collapsed/expanded choice sticks.
 */
export const useSidebarStore = create<SidebarState>()(
  persist(
    (set) => ({
      open: true,
      setOpen: (open) => set({ open }),
      toggle: () => set((s) => ({ open: !s.open })),
    }),
    { name: 'siora-chat-sidebar' },
  ),
)