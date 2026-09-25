import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

type Mode = 'light' | 'dark'

export type ThemeName = 'ink' | 'obsidian'

export type Theme = {
  name: ThemeName
  label: string
  swatch: string
}

export const THEMES: Theme[] = [
  {
    name: 'ink',
    label: 'Siora Ink',
    swatch: 'linear-gradient(135deg, #4f46e5 0%, #1e293b 100%)',
  },
  {
    name: 'obsidian',
    label: 'Obsidian',
    swatch: 'linear-gradient(135deg, #6366f1 0%, #111111 100%)',
  },
]

type ThemeProviderProps = {
  children: React.ReactNode
  defaultTheme?: ThemeName
  defaultMode?: Mode
  storageKey?: string
}

type ThemeProviderState = {
  theme: ThemeName
  mode: Mode
  setTheme: (theme: ThemeName) => void
  setMode: (mode: Mode) => void
  toggleMode: () => void
}

const ThemeProviderContext = createContext<ThemeProviderState | undefined>(undefined)

function readStored(key: string, allowed: string[]): string | undefined {
  if (typeof window === 'undefined') return undefined
  const stored = window.localStorage.getItem(key)
  if (stored && allowed.includes(stored)) return stored
  return undefined
}

export function ThemeProvider({
  children,
  defaultTheme = 'ink',
  defaultMode = 'light',
  storageKey = 'siora-theme',
}: ThemeProviderProps) {
  const [theme, setThemeState] = useState<ThemeName>(defaultTheme)
  const [mode, setModeState] = useState<Mode>(defaultMode)

  useEffect(() => {
    const storedTheme = readStored(`${storageKey}:theme`, ['ink', 'obsidian'])
    const storedMode = readStored(`${storageKey}:mode`, ['light', 'dark'])
    const resolvedMode: Mode =
      (storedMode as Mode) ??
      (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : defaultMode)

    setThemeState((storedTheme as ThemeName) ?? defaultTheme)
    setModeState(resolvedMode)
  }, [storageKey, defaultTheme, defaultMode])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.classList.toggle('dark', mode === 'dark')
  }, [theme, mode])

  const setTheme = useCallback(
    (next: ThemeName) => {
      window.localStorage.setItem(`${storageKey}:theme`, next)
      setThemeState(next)
    },
    [storageKey],
  )

  const setMode = useCallback(
    (next: Mode) => {
      window.localStorage.setItem(`${storageKey}:mode`, next)
      setModeState(next)
    },
    [storageKey],
  )

  const toggleMode = useCallback(() => {
    setMode(mode === 'dark' ? 'light' : 'dark')
  }, [mode, setMode])

  const value = useMemo(
    () => ({ theme, mode, setTheme, setMode, toggleMode }),
    [theme, mode, setTheme, setMode, toggleMode],
  )

  return <ThemeProviderContext.Provider value={value}>{children}</ThemeProviderContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeProviderContext)
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return context
}