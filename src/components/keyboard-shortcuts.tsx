'use client'

import { useEffect } from 'react'
import { useSidebar } from '#/components/ui/sidebar'
import { goToNewChat } from '#/lib/router'
import { useCommandMenuStore } from '#/lib/stores/command-menu'

/**
 * Global keyboard shortcuts:
 *   Cmd/Ctrl + K    → command bar (VS Code-style palette)
 *   Cmd/Ctrl + B    → toggle sidebar
 *   Alt + Shift + O → start a new chat
 * Mounted inside <SidebarProvider /> in the app layout.
 */
export function KeyboardShortcuts() {
  const { toggleSidebar } = useSidebar()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      const key = e.key.toLowerCase()

      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && key === 'k') {
        e.preventDefault()
        useCommandMenuStore.getState().toggle()
        return
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && key === 'b') {
        e.preventDefault()
        toggleSidebar()
        return
      }
      if (e.altKey && e.shiftKey && key === 'o') {
        e.preventDefault()
        goToNewChat()
        return
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleSidebar])

  return null
}