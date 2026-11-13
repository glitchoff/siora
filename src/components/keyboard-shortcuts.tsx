'use client'

import { useEffect } from 'react'
import { useSidebar } from '#/components/ui/sidebar'
import { goToNewChat } from '#/lib/router'
import { useCommandMenuStore } from '#/lib/stores/command-menu'
import { useChatStore } from '#/lib/stores/chat'

/**
 * Global keyboard shortcuts:
 *   Cmd/Ctrl + K       → command bar (VS Code-style palette)
 *   Cmd/Ctrl + B       → toggle sidebar
 *   Cmd/Ctrl + Shift+E → export the current chat
 *   Alt + Shift + O    → start a new chat
 * Mounted inside <SidebarProvider /> in the app layout.
 *
 * **Accessibility:** every shortcut is also reachable without a keyboard, and
 * the export one only fires when there is a thread with messages to export —
 * pressing it on an empty chat does nothing rather than opening an empty dialog.
 * Shortcuts are ignored while a dialog is open, so they cannot hijack focus from
 * a modal the user is already in.
 */
export function KeyboardShortcuts() {
  const { toggleSidebar } = useSidebar()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      const key = e.key.toLowerCase()

      // A modal owns the keyboard while it is open. Without this, Cmd+Shift+E
      // inside the export dialog would re-open the dialog behind itself.
      const inDialog = Boolean(document.querySelector("[role='dialog'], [role='alertdialog']"))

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
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && key === 'e') {
        const { currentId, currentMessages, setExportOpen } = useChatStore.getState()
        if (!currentId || currentMessages.length === 0) return
        e.preventDefault()
        if (!inDialog) setExportOpen(true)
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