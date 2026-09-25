import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/c')({
  component: () => (
    <div className="flex h-screen flex-col items-center justify-center gap-4">
      <h1 className="text-2xl font-semibold">Chats</h1>
      <p className="text-muted-foreground">Sidebar + chat list coming with Phase 2 UI.</p>
    </div>
  ),
})
