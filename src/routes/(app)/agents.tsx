import { createFileRoute } from '@tanstack/react-router'
import { Sparkles } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Badge } from '#/components/ui/badge'
import { Card, CardContent } from '#/components/ui/card'
import { getPublicModes } from '#/lib/modes/catalog'
import { MODE_CATEGORY_LABEL } from '#/lib/modes/types'
import { useChatStore } from '#/lib/stores/chat'
import { goTo } from '#/lib/router'

export const Route = createFileRoute('/(app)/agents')({
  component: AgentsPage,
})

function AgentsPage() {
  const modes = getPublicModes()
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)

  return (
    <div className="mx-auto w-full max-w-5xl p-4 lg:p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Modes</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Specialized agents, each with its own personality and toolset. Pick one and
        it carries into your new chat — switch anytime from the composer.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        {modes.map((mode) => (
          <Card key={mode.id} className="flex flex-col">
            <CardContent className="flex flex-1 flex-col gap-3 py-5">
              <div className="flex items-start gap-3">
                <span
                  aria-hidden
                  className={`flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${mode.gradient}`}
                >
                  <Sparkles size={16} className="opacity-80" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-semibold text-foreground">{mode.name}</p>
                    <Badge variant="secondary">{MODE_CATEGORY_LABEL[mode.category]}</Badge>
                  </div>
                  <p className="truncate text-[12px] text-muted-foreground">{mode.tagline}</p>
                </div>
              </div>

              <p className="text-sm text-muted-foreground">{mode.description}</p>

              {mode.suggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {mode.suggestions.slice(0, 3).map((s) => (
                    <span
                      key={s}
                      className="rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-auto pt-1">
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    setSelectedMode(mode.id)
                    goTo('/c/new')
                  }}
                >
                  Chat as {mode.name}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
