import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/pricing')({
  component: () => (
    <div className="flex h-screen flex-col items-center justify-center gap-4">
      <h1 className="text-2xl font-semibold">Pricing</h1>
      <p className="text-muted-foreground">Placeholder - ported with its phase.</p>
    </div>
  ),
})
