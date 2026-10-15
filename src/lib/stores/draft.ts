/**
 * Per-thread composer drafts, persisted to localStorage.
 *
 * Drafts are keyed by thread id (a unique UUID), so no user namespace is
 * needed. They survive full page reloads (zustand `persist` middleware) and
 * thread switches. A brand-new chat uses the sentinel key "new" until it
 * becomes a real thread.
 */
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export interface DraftStore {
  drafts: Record<string, string>
  getDraft: (chatId: string) => string
  setDraft: (chatId: string, text: string) => void
  clearDraft: (chatId: string) => void
}

const MAX_DRAFTS = 50

export const useDraftStore = create<DraftStore>()(
  persist(
    (set, get) => ({
      drafts: {},
      getDraft: (chatId) => get().drafts[chatId] ?? '',
      setDraft: (chatId, text) =>
        set((s) => {
          const drafts = { ...s.drafts }
          if (text) drafts[chatId] = text
          else delete drafts[chatId]
          // Evict the oldest keys beyond the cap so the store can't grow
          // without bound across many threads.
          const keys = Object.keys(drafts)
          while (keys.length > MAX_DRAFTS) {
            delete drafts[keys.shift() as string]
          }
          return { drafts }
        }),
      clearDraft: (chatId) =>
        set((s) => {
          if (!(chatId in s.drafts)) return s
          const drafts = { ...s.drafts }
          delete drafts[chatId]
          return { drafts }
        }),
    }),
    { name: 'siora-drafts', storage: createJSONStorage(() => localStorage) },
  ),
)