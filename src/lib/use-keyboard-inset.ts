import { useEffect, useState } from "react"

/**
 * Height the on-screen keyboard is covering, in CSS px (0 when closed).
 *
 * `dvh` and the `interactive-widget=resizes-content` hint do not reliably track
 * the keyboard on iOS Safari: the layout viewport keeps its full height while
 * the visual viewport shrinks, so a composer pinned to the bottom of the layout
 * viewport ends up *behind* the keyboard. Adding this as bottom padding lifts it
 * back into view.
 *
 * Uses `window.visualViewport`, available in every browser we target; where it
 * is missing this stays 0 and callers fall back to plain `dvh`.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0)

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return

    // Smaller deltas are URL-bar collapse / scroll jitter, not a keyboard.
    const MIN_KEYBOARD = 120

    const measure = () => {
      const occluded = window.innerHeight - vv.height - vv.offsetTop
      setInset(occluded > MIN_KEYBOARD ? Math.round(occluded) : 0)
    }

    measure()
    vv.addEventListener("resize", measure)
    vv.addEventListener("scroll", measure)
    return () => {
      vv.removeEventListener("resize", measure)
      vv.removeEventListener("scroll", measure)
    }
  }, [])

  return inset
}
