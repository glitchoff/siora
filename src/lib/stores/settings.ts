import { create } from 'zustand'

const STORAGE_KEY = 'siora-settings'

interface SettingsState {
  chatOutlineEnabled: boolean
  setChatOutlineEnabled: (enabled: boolean) => void
}

function loadOutline(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return typeof parsed.chatOutlineEnabled === 'boolean'
      ? parsed.chatOutlineEnabled
      : true
  } catch {
    return true
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  chatOutlineEnabled: loadOutline(),
  setChatOutlineEnabled: (enabled) => {
    set({ chatOutlineEnabled: enabled })
    try {
      const current = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...current, chatOutlineEnabled: enabled }),
      )
    } catch {
      // storage unavailable
    }
  },
}))