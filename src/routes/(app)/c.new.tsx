import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/(app)/c/new')({
  component: () => (
    <div className="flex h-full w-full min-w-0 flex-col items-center justify-center gap-4">
      <h1 className="text-2xl font-semibold">Siora</h1>
      <p className="text-muted-foreground">Chat UI coming in Phase 2 — engine is next.</p>
    </div>
  ),
})
