import { createFileRoute } from '@tanstack/react-router'
import { Sparkles } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { getPublicModes } from '#/lib/modes/registry'
import { useChatStore } from '#/lib/stores/chat'
import { goTo } from '#/lib/router'

export const Route = createFileRoute('/(app)/agents')({
  component: AgentsPage,
})

function AgentsPage() {
  const modes = getPublicModes()
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)

  return (
    <div className="flex h-full w-full min-w-0 flex-col">
      <div className="flex flex-col gap-1 px-6 pt-6 pb-4">
        <h1 className="text-2xl font-semibold">Modes</h1>
        <p className="text-sm text-muted-foreground">
          Pick a mode to chat in — each has its own personality and toolset. Start a
          chat and it&apos;ll carry the active mode with it.
        </p>
      </div>

      <div className="grid w-full grid-cols-1 gap-4 overflow-y-auto px-6 pb-6 md:grid-cols-2 xl:grid-cols-3">
        {modes.map((mode) => (
          <div
            key={mode.id}
            className="flex flex-col gap-3 rounded-xl border border-border/60 bg-popover p-5 shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="flex items-center gap-3">
              <span
                className={`flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${mode.gradient}`}
              >
                <Sparkles size={16} className="opacity-80" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">{mode.name}</p>
                <p className="truncate text-[12px] text-muted-foreground">{mode.tagline}</p>
              </div>
            </div>
            <p className="text-[13px] leading-snug text-muted-foreground">{mode.description}</p>
            <div className="mt-auto">
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                onClick={() => {
                  setSelectedMode(mode.id)
                  goTo('/c/new')
                }}
              >
                Chat as {mode.name}
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}