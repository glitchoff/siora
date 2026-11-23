import { createFileRoute, redirect } from '@tanstack/react-router'

/**
 * There is no notes library page. Notes are found and opened in the side pane
 * beside the chat (the note switcher in `note-switcher.tsx`), so this route
 * exists only so an old link does not 404 — it sends you back to the app.
 */
export const Route = createFileRoute('/(app)/notes/')({
  beforeLoad: () => {
    throw redirect({ to: '/chats' })
  },
})
