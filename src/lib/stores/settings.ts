import { create } from 'zustand'
import { DEFAULT_BACKGROUND, type BackgroundId } from '#/lib/backgrounds'

const STORAGE_KEY = 'siora-settings'

export type FontSize = 'Small' | 'Medium' | 'Large' | 'Extra Large'

export type ToolGroupStyle = 'pills' | 'rail' | 'inline' | 'card'

interface SettingsState {
  chatOutlineEnabled: boolean
  setChatOutlineEnabled: (enabled: boolean) => void
  /** Hide the elapsed time shown during reasoning and tool steps. */
  hideReasoningTimer: boolean
  setHideReasoningTimer: (hide: boolean) => void
  fontSize: FontSize
  setFontSize: (size: FontSize) => void
  toolGroupStyle: ToolGroupStyle
  setToolGroupStyle: (style: ToolGroupStyle) => void
  /** Image behind the new-chat screen. See `#/lib/backgrounds`. */
  background: BackgroundId
  setBackground: (id: BackgroundId) => void
  /** Whether a custom image exists in IndexedDB, for the picker. */
  hasCustomBackground: boolean
  setHasCustomBackground: (has: boolean) => void
}

const FONT_SIZES: Record<FontSize, string> = {
  Small: '14px',
  Medium: '16px',
  Large: '18px',
  'Extra Large': '20px',
}

function load<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return parsed[key] ?? fallback
  } catch {
    return fallback
  }
}

function persist(patch: Record<string, unknown>): boolean {
  try {
    const current = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...patch }))
    return true
  } catch {
    // storage unavailable or full
    return false
  }
}

export function applyFontSize(size: FontSize) {
  document.documentElement.style.fontSize = FONT_SIZES[size] ?? ''
}

export const useSettingsStore = create<SettingsState>((set) => ({
  chatOutlineEnabled: load('chatOutlineEnabled', true),
  setChatOutlineEnabled: (enabled) => {
    set({ chatOutlineEnabled: enabled })
    persist({ chatOutlineEnabled: enabled })
  },
  hideReasoningTimer: load('hideReasoningTimer', false),
  setHideReasoningTimer: (hide) => {
    set({ hideReasoningTimer: hide })
    persist({ hideReasoningTimer: hide })
  },
  fontSize: load<FontSize>('fontSize', 'Medium'),
  setFontSize: (size) => {
    set({ fontSize: size })
    persist({ fontSize: size })
    applyFontSize(size)
  },
  toolGroupStyle: load<ToolGroupStyle>('toolGroupStyle', 'pills'),
  setToolGroupStyle: (style) => {
    set({ toolGroupStyle: style })
    persist({ toolGroupStyle: style })
  },
  background: load<BackgroundId>('background', DEFAULT_BACKGROUND),
  setBackground: (id) => {
    set({ background: id })
    persist({ background: id })
  },
  // Only a flag here. The image itself is a blob in IndexedDB, read by
  // `ChatBackground` and the picker; see `#/lib/background-storage`.
  hasCustomBackground: load<boolean>('hasCustomBackground', false),
  setHasCustomBackground: (has) => {
    set({ hasCustomBackground: has })
    persist({ hasCustomBackground: has })
  },
}))