"use client"

import { createContext, useContext, type ReactNode } from 'react'
import { WebHaptics } from 'web-haptics'

interface HapticsContextValue {
  trigger: (
    preset?:
      | string
      | number
      | number[]
      | { duration: number; delay?: number; intensity?: number }[]
      | {
          pattern: { duration: number; delay?: number; intensity?: number }[]
          description?: string
        },
    options?: { intensity?: number },
  ) => Promise<void>
  cancel: () => void
  isSupported: boolean
}

const HapticsContext = createContext<HapticsContextValue | null>(null)

const haptics = new WebHaptics()

export function HapticsProvider({ children }: { children: ReactNode }) {
  return (
    <HapticsContext.Provider
      value={{
        trigger: (input, options) => haptics.trigger(input, options),
        cancel: () => haptics.cancel(),
        isSupported: WebHaptics.isSupported,
      }}
    >
      {children}
    </HapticsContext.Provider>
  )
}

export function useHaptics() {
  const ctx = useContext(HapticsContext)
  if (!ctx) throw new Error('useHaptics must be used within <HapticsProvider>')
  return ctx
}