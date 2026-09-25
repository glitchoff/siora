import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/contact')({
  component: () => (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background text-foreground">
      <h1 className="text-2xl font-semibold">Contact Us</h1>
      <p className="text-muted-foreground">Placeholder - ported from siora-chat content later.</p>
    </div>
  ),
})
