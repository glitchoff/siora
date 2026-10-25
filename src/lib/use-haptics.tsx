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

/**
 * Named haptic moments, so call sites say *what happened* instead of picking a
 * raw preset. One place to retune the feel of the whole app.
 *
 *   tap       — light acknowledgement: a picker row, a copy, a scroll-to-bottom
 *   select    — a value actually changed (mode, model, tab)
 *   success   — something completed: message sent, file uploaded, saved
 *   nudge     — refused but not fatal: over the char limit, bad file type
 *   error     — an operation failed
 *   impact    — a sheet/drawer opening or closing
 */
export type HapticMoment = 'tap' | 'select' | 'success' | 'nudge' | 'error' | 'impact'

/**
 * Every moment is a single short pulse. The library's stock `success` /
 * `warning` presets are two-pulse bursts (30+40ms, 40+40ms at high intensity)
 * which read as a jarring double-buzz on the send button — the one place they
 * fired most. A send should acknowledge, not announce.
 */
const MOMENTS: Record<HapticMoment, Parameters<HapticsContextValue['trigger']>[0]> = {
  tap: [{ duration: 8, intensity: 0.3 }],
  select: [{ duration: 10, intensity: 0.4 }],
  success: [{ duration: 14, intensity: 0.5 }],
  nudge: [{ duration: 20, intensity: 0.5 }],
  error: [{ duration: 24, intensity: 0.7 }],
  impact: [{ duration: 12, intensity: 0.4 }],
}

/** Fire a named haptic moment. Safe to call anywhere — a no-op where the
 *  device has no vibration, and it never throws into the caller. */
export function useHapticMoment() {
  const { trigger } = useHaptics()
  return (moment: HapticMoment) => {
    void trigger(MOMENTS[moment]).catch(() => {})
  }
}