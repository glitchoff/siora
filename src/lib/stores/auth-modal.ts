/**
 * Auth modal store.
 *
 * Split out of the chat store because it's a global UI concern, not part of the
 * conversation: the composer ("Sign in to save") and the new-chat guest banner
 * both open the same dialog.
 */
import { create } from 'zustand'

interface AuthModalState {
  isOpen: boolean
  open: () => void
  close: () => void
}

export const useAuthModal = create<AuthModalState>(set => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
}))
