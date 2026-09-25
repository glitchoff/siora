import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/refund')({
  component: () => (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background text-foreground">
      <h1 className="text-2xl font-semibold">Refund Policy</h1>
      <p className="text-muted-foreground">Placeholder - ported from siora-chat content later.</p>
    </div>
  ),
})
