import { createFileRoute, Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { SearchIcon, History, Loader2Icon, Settings2, CalendarClock } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { buttonVariants } from '#/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import { Card, CardContent } from '#/components/ui/card'
import { Input } from '#/components/ui/input'
import { cn } from '#/lib/utils'
import { useConnectionGate } from '#/lib/mcp/use-connection-gate'
import { getPublicModes, getModeConfig } from '#/lib/modes/catalog'
import { getRecentAgentModes, touchRecentAgent } from '#/lib/modes/recent-agents'
import { useChatStore } from '#/lib/stores/chat'
import { useAgents } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { goTo, goToThread } from '#/lib/router'
import { toast } from 'sonner'
import { pageHead } from '#/lib/head'
import { site } from '#/lib/seo'

// Child of the `/(app)/agents` layout (route.tsx). The grid is `/agents`.
export const Route = createFileRoute('/(app)/agents/')({
  head: () =>
    pageHead({
      path: '/agents',
      title: `Agents - ${site.name}`,
      description: `Purpose-built agents that run on demand or on a schedule: research, browser work, document generation, contract review, prototypes and more.`,
    }),
  component: AgentsPage,
})

/** Start a new chat in a mode, with an optional prompt prefilled + auto-sent. */
function startChat(modeId: string, setMode: (id: string) => void, prompt?: string) {
  setMode(modeId)
  touchRecentAgent(modeId)
  if (!prompt) {
    goTo('/c/new')
    return
  }
  const id = crypto.randomUUID()
  const title = prompt.length > 50 ? prompt.slice(0, 47) + '...' : prompt
  goToThread({ threadId: id, title, pendingMessage: { text: prompt } })
}

/**
 * Refuse to start a chat when a required connector is missing.
 *
 * Shared by every entry point (catalogue card, recently-used chip, agent page)
 * so the rule cannot drift between them. Returns true when the start was
 * blocked, so callers read as `if (blockedByConnections(...)) return`.
 *
 * The server enforces the same thing; this exists so the user is stopped before
 * they type a prompt, not after they send it.
 */
function AgentsPage() {
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)
  const modes = getPublicModes()
  const gate = useConnectionGate()

  const [query, setQuery] = useState('')

  // Per-user overlay: fetched on the client when signed in. The page itself is
  // SSG and renders the full catalogue for bots/anon regardless. `agentsLoaded`
  // gates the Add/Active toggle so it never flashes the wrong state.
  const { enabled, toggleAgent, isAnon, agentsLoaded } = useAgents()
  const [toggling, setToggling] = useState<string | null>(null)

  // Connection state for the gate. Fetched once when the page opens, so a card
  // for an agent that needs a connector can refuse before the chat starts.
  /** Start a chat, unless the agent's required connection is missing. */
  const tryStart = (modeId: string) => {
    const mode = modes.find((m) => m.id === modeId)
    if (mode && gate.blocked(mode)) return
    startChat(modeId, setSelectedMode)
  }

  // Recently used — local (localStorage), works for anon too.
  const recentModes = getRecentAgentModes()

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return modes
    return modes.filter((m) =>
      m.name.toLowerCase().includes(q) ||
      m.tagline.toLowerCase().includes(q) ||
      m.description.toLowerCase().includes(q),
    )
  }, [query, modes])

  async function onToggle(modeId: string, on: boolean) {
    if (isAnon) {
      useAuthModal.getState().open()
      return
    }
    setToggling(modeId)
    const result = await toggleAgent(modeId, on)
    setToggling(null)
    if (!result.ok) toast.error(result.error ?? 'Could not update agent.')
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Agents</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Agents that do a specific job end to end — review your games, build
            a paper, compare models on one question. Add one and it joins the
            picker beside Siora.
          </p>
        </div>
        <Link
          to="/agents/manage"
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0 gap-1.5 rounded-full')}
        >
          <Settings2 size={14} aria-hidden />
          Manage
          {agentsLoaded && enabled.length > 0 && (
            <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-primary">
              {enabled.filter((id) => id !== 'siora').length}
            </span>
          )}
        </Link>
      </header>

      {/* Search — above everything so it's reachable on mobile. */}
      <div className="mb-6">
        <div className="relative max-w-md">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search agents…"
            className="pl-9"
          />
        </div>
      </div>

      {/* Recently used — below search, hidden while searching. */}
      {!query.trim() && recentModes.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <History size={12} aria-hidden />
            Recently used
          </h2>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {recentModes.slice(0, 8).map((m) => (
              <button
                key={m.id}
                onClick={() => tryStart(m.id)}
                className="tap-44 flex h-11 shrink-0 items-center gap-2 rounded-full border border-border/70 bg-background px-3 text-xs text-foreground/80 transition-colors hover:border-[var(--lagoon)]/60 hover:text-foreground sm:h-8"
              >
                <span
                  aria-hidden
                  className={`flex size-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${m.gradient} text-foreground`}
                >
                  <m.icon className="size-3" />
                </span>
                {m.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Catalogue grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((mode) => (
          <AgentCard
            key={mode.id}
            mode={mode}
            enabled={enabled.includes(mode.id)}
            agentsLoaded={agentsLoaded}
            toggling={toggling === mode.id}
            onToggle={onToggle}
            onChat={() => tryStart(mode.id)}
          />
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-14 text-center">
          <SearchIcon className="size-8 text-muted-foreground/40" aria-hidden />
          <p className="text-sm text-muted-foreground">No agents match “{query}”.</p>
          <Button variant="ghost" size="sm" onClick={() => setQuery('')}>
            Clear search
          </Button>
        </div>
      )}

      {/* The requirement dialog, opened by any blocked start on this page. */}
      {gate.dialog}
    </div>
  )
}

function AgentCard({
  mode,
  enabled,
  agentsLoaded,
  toggling,
  onToggle,
  onChat,
}: {
  mode: NonNullable<ReturnType<typeof getModeConfig>>
  enabled: boolean
  agentsLoaded: boolean
  toggling: boolean
  onToggle: (id: string, on: boolean) => void
  onChat: () => void
}) {
  return (
    <Card className="flex flex-col bg-card/50 transition-[background-color,border-color,box-shadow] duration-150 hover:bg-card hover:border-[var(--lagoon)]/30 hover:shadow-md">
      <CardContent className="flex flex-1 flex-col gap-3 py-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className={`flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${mode.gradient} text-foreground`}
          >
            <mode.icon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                to="/agents/$agentId"
                params={{ agentId: mode.id }}
                className="truncate font-semibold text-[var(--lagoon)] transition-colors hover:text-[var(--lagoon-deep)]"
              >
                {mode.name}
              </Link>
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <p className="truncate text-[12px] text-muted-foreground">{mode.tagline}</p>
              {mode.capabilities?.schedule?.schedulable && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span
                        className="flex shrink-0 cursor-help items-center text-muted-foreground/70"
                        aria-label="Supports scheduled runs"
                      />
                    }
                  >
                    <CalendarClock className="size-3.5" aria-hidden />
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={4}>
                    Supports scheduled runs
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
          </div>
          {/* Add/Active sits right next to the title. Only offered once the
              user's enabled set has hydrated — never flash a wrong state. */}
          {agentsLoaded ? (
            <Button
              size="sm"
              variant={enabled ? 'default' : 'outline'}
              onClick={() => onToggle(mode.id, !enabled)}
              disabled={toggling}
              className="h-11 shrink-0 sm:h-8"
              aria-pressed={enabled}
            >
              {toggling ? <Loader2Icon size={14} className="animate-spin" aria-hidden /> : enabled ? 'Active' : 'Add'}
            </Button>
          ) : (
            <Button size="sm" variant="outline" disabled className="shrink-0">
              <Loader2Icon size={14} className="animate-spin" aria-hidden />
            </Button>
          )}
        </div>

        <p className="text-sm text-muted-foreground">{mode.description}</p>

        {/* Actions: chat on the left; Setup only for schedulable agents
            (the title link already covers details for the rest). */}
        <div className="mt-auto flex items-center gap-2 pt-1">
          <Button size="sm" className="h-11 shrink-0 sm:h-8" onClick={onChat}>
            Start chat
          </Button>
          {mode.capabilities?.schedule?.schedulable && (
            <Link
              to="/agents/$agentId"
              params={{ agentId: mode.id }}
              className={cn(
                buttonVariants({ variant: 'outline', size: 'sm' }),
                'ml-auto h-11 shrink-0 sm:h-8',
              )}
            >
              Setup
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  )
}