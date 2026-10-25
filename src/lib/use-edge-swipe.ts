import { useEffect, useRef } from "react"

/**
 * Edge-swipe gestures for a side panel (the mobile sidebar sheet).
 *
 * Two gestures, both native-feeling and both only on touch:
 *   - drag in from the left edge  → open
 *   - drag the open panel to the left → close
 *
 * The panel itself is left to its own transition; this only decides *when* to
 * call open/close, so the sheet's existing animation still runs. A gesture is
 * committed past `COMMIT_PX` of horizontal travel and only if it is clearly
 * horizontal — a vertical drag is a scroll and must be ignored.
 */
const EDGE_PX = 24
const COMMIT_PX = 64

export function useEdgeSwipe({
  open,
  onOpen,
  onClose,
  enabled = true,
}: {
  open: boolean
  onOpen: () => void
  onClose: () => void
  enabled?: boolean
}) {
  // Keep the latest callbacks without re-binding listeners on every render.
  const cb = useRef({ open, onOpen, onClose })
  cb.current = { open, onOpen, onClose }

  useEffect(() => {
    if (!enabled) return

    let startX = 0
    let startY = 0
    let tracking = false

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      const t = e.touches[0]!
      const { open: isOpen } = cb.current

      // Closed: only a drag that *starts* at the left edge opens the panel.
      // Open: any drag on the panel may close it.
      if (!isOpen && t.clientX > EDGE_PX) return

      startX = t.clientX
      startY = t.clientY
      tracking = true
    }

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking) return
      const t = e.touches[0]!
      const dx = t.clientX - startX
      const dy = t.clientY - startY

      // Vertical intent wins: let the scroll through untouched.
      if (Math.abs(dy) > Math.abs(dx)) {
        tracking = false
        return
      }

      const { open: isOpen, onOpen: openFn, onClose: closeFn } = cb.current
      if (!isOpen && dx > COMMIT_PX) {
        tracking = false
        openFn()
      } else if (isOpen && dx < -COMMIT_PX) {
        tracking = false
        closeFn()
      }
    }

    const onTouchEnd = () => {
      tracking = false
    }

    window.addEventListener("touchstart", onTouchStart, { passive: true })
    window.addEventListener("touchmove", onTouchMove, { passive: true })
    window.addEventListener("touchend", onTouchEnd, { passive: true })
    window.addEventListener("touchcancel", onTouchEnd, { passive: true })
    return () => {
      window.removeEventListener("touchstart", onTouchStart)
      window.removeEventListener("touchmove", onTouchMove)
      window.removeEventListener("touchend", onTouchEnd)
      window.removeEventListener("touchcancel", onTouchEnd)
    }
  }, [enabled])
}
