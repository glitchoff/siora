import { createFileRoute, useParams } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/c/$id')({
  component: () => {
    const { id } = useParams({ from: '/_app/c/$id' })
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4">
        <h1 className="text-2xl font-semibold">Chat {id}</h1>
        <p className="text-muted-foreground">Chat UI coming in Phase 2.</p>
      </div>
    )
  },
})
