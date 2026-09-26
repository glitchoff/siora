import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/(app)/settings')({
  component: () => (
    <div className="flex h-full w-full min-w-0 flex-col items-center justify-center gap-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <p className="text-muted-foreground">Placeholder - ported with its phase.</p>
    </div>
  ),
})
