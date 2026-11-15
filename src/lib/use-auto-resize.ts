import { useRef, useCallback, type ForwardedRef } from 'react'

/**
 * Shared hook for auto-resizing a textarea to fit its content, capped at a max height.
 *
 * Pass `externalRef` when the textarea's node is also needed by a parent (a
 * `forwardRef` from a composer, say). The hook then uses that ref directly
 * instead of its own, so both callers point at the same node — no
 * `useImperativeHandle` snapshot to go stale.
 */
export function useAutoResize(
  maxHeight = 200,
  externalRef?: ForwardedRef<HTMLTextAreaElement>,
) {
  const ownRef = useRef<HTMLTextAreaElement>(null)
  // A callback ref is not a RefObject, so it cannot be used as one. Rather than
  // accept it and quietly never fire it, fall back to the internal ref — no
  // caller in this repo passes the callback form.
  const textareaRef =
    externalRef && typeof externalRef === 'object' ? externalRef : ownRef

  const autoResize = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, maxHeight) + 'px'
  }, [maxHeight, textareaRef])

  return { textareaRef, autoResize }
}
