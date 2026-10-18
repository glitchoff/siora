import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { ArrowLeft, Loader2Icon, MessageSquare, Trash2 } from 'lucide-react'
import { getModeConfig } from '#/lib/modes/catalog'
import { MODE_CATEGORY_LABEL } from '#/lib/modes/types'
import { Badge } from '#/components/ui/badge'
import { Button, buttonVariants } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { cn } from '#/lib/utils'
import { useAgents } from '#/lib/use-user'
import { useChatStore } from '#/lib/stores/chat'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { useHaptics } from '#/lib/use-haptics'
import { goTo } from '#/lib/router'
import { toast } from 'sonner'

export const Route = createFileRoute('/(app)/agents/manage')({
  component: ManageAgentsPage,
})

function ManageAgentsPage() {
  const { enabled, toggleAgent, isAnon, agentsLoaded } = useAgents()
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)
  const { trigger: haptic } = useHaptics()
  const [removing, setRemoving] = useState<string | null>(null)

  const modes = enabled
    .filter((id) => id !== 'siora')
    .map((id) => getModeConfig(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))

  function startChat(id: string) {
    setSelectedMode(id)
    goTo('/c/new')
  }

  async function remove(id: string) {
    if (isAnon) {
      useAuthModal.getState().open()
      return
    }
    setRemoving(id)
    const result = await toggleAgent(id, false)
    setRemoving(null)
    if (result.ok) haptic('success')
    else toast.error(result.error ?? 'Could not remove agent.')
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8">
      <Link
        to="/agents"
        className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-2 mb-6')}
      >
        <ArrowLeft className="size-4" />
        All agents
      </Link>

      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Manage agents</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Your added agents. Remove any of them in one go, no searching needed.
        </p>
      </header>

      {!agentsLoaded ? (
        <div className="flex items-center justify-center py-14 text-muted-foreground">
          <Loader2Icon className="size-5 animate-spin" aria-hidden />
        </div>
      ) : modes.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="text-sm font-medium">No agents added yet</p>
            <p className="max-w-xs text-xs text-muted-foreground">
              Browse the catalogue and add the agents you want in your composer.
            </p>
            <Link
              to="/agents"
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
            >
              Browse all agents
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {modes.map((mode) => (
            <Card key={mode.id} className="py-0">
              <CardContent className="flex items-center gap-3 py-3">
                <span
                  aria-hidden
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-foreground',
                    mode.gradient,
                  )}
                >
                  <mode.icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold">{mode.name}</p>
                    <Badge variant="secondary" className="rounded-full">
                      {MODE_CATEGORY_LABEL[mode.category]}
                    </Badge>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{mode.tagline}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => startChat(mode.id)}
                  aria-label={`Chat as ${mode.name}`}
                >
                  <MessageSquare className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => remove(mode.id)}
                  disabled={removing === mode.id}
                  aria-label={`Remove ${mode.name}`}
                  className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  {removing === mode.id ? (
                    <Loader2Icon className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
