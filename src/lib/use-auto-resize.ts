import { useRef, useCallback } from 'react'

/** Shared hook for auto-resizing a textarea to fit its content, capped at a max height. */
export function useAutoResize(maxHeight = 200) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const autoResize = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, maxHeight) + 'px'
  }, [maxHeight])

  return { textareaRef, autoResize }
}