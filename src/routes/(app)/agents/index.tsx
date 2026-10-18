import { createFileRoute, Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { SearchIcon, History, Loader2Icon } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { buttonVariants } from '#/components/ui/button'
import { Badge } from '#/components/ui/badge'
import { Card, CardContent } from '#/components/ui/card'
import { Input } from '#/components/ui/input'
import { cn } from '#/lib/utils'
import { getPublicModes, getAgentCategories, getModeConfig } from '#/lib/modes/catalog'
import { MODE_CATEGORY_LABEL } from '#/lib/modes/types'
import { getRecentAgentModes, touchRecentAgent } from '#/lib/modes/recent-agents'
import { useChatStore } from '#/lib/stores/chat'
import { useAgents } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { goTo, goToThread } from '#/lib/router'
import { toast } from 'sonner'

// Child of the `/(app)/agents` layout (route.tsx). The grid is `/agents`.
export const Route = createFileRoute('/(app)/agents/')({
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

function AgentsPage() {
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)
  const modes = getPublicModes()
  const categories = getAgentCategories()

  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  // Toggle for the "recently used" panel (opened from the header button/history).
  const [showRecent, setShowRecent] = useState(false)

  // Per-user overlay: fetched on the client when signed in. The page itself is
  // SSG and renders the full catalogue for bots/anon regardless. `agentsLoaded`
  // gates the Add/Active toggle so it never flashes the wrong state.
  const { enabled, toggleAgent, isAnon, agentsLoaded } = useAgents()
  const [toggling, setToggling] = useState<string | null>(null)

  // Enabled agents — DB-backed (≤5), the source of truth.
  const enabledModes = useMemo(
    () =>
      enabled
        .filter(id => id !== 'siora')
        .map(id => getModeConfig(id))
        .filter((m): m is NonNullable<typeof m> => Boolean(m)),
    [enabled],
  )
  // Recently used — local (localStorage), works for anon too.
  const recentModes = getRecentAgentModes()

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return modes.filter((m) => {
      if (category !== 'all' && m.category !== category) return false
      if (!q) return true
      return (
        m.name.toLowerCase().includes(q) ||
        m.tagline.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        MODE_CATEGORY_LABEL[m.category].toLowerCase().includes(q)
      )
    })
  }, [query, category, modes])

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
            Specialist modes with their own personality and toolset. Siora, the
            default, already has everything on.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowRecent((v) => !v)}
          className="flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          aria-expanded={showRecent}
          aria-label={showRecent ? 'Hide recently used' : 'Show recently used'}
        >
          <History size={13} aria-hidden />
          Recent
        </button>
      </header>

      {/* Enabled agents — per-user, quick access */}
      {agentsLoaded && enabledModes.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Enabled
          </h2>
          <div className="flex flex-wrap gap-2">
            {enabledModes.map((m) => (
              <button
                key={m.id}
                onClick={() => startChat(m.id, setSelectedMode)}
                className="flex items-center gap-2 rounded-full border border-[var(--lagoon)]/40 bg-[var(--lagoon)]/5 px-3 py-1.5 text-xs text-foreground/90 transition-colors hover:border-[var(--lagoon)]/60 hover:text-foreground"
              >
                <span
                  aria-hidden
                  className={`flex size-5 items-center justify-center rounded-full bg-gradient-to-br ${m.gradient} text-foreground`}
                >
                  <m.icon className="size-3" />
                </span>
                {m.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Recently used — local, no session needed */}
      {showRecent && recentModes.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <History size={12} aria-hidden />
            Recently used
          </h2>
          <div className="flex flex-wrap gap-2">
            {recentModes.slice(0, 8).map((m) => (
              <button
                key={m.id}
                onClick={() => startChat(m.id, setSelectedMode)}
                className="flex items-center gap-2 rounded-full border border-border/70 bg-background px-3 py-1.5 text-xs text-foreground/80 transition-colors hover:border-[var(--lagoon)]/60 hover:text-foreground"
              >
                <span
                  aria-hidden
                  className={`flex size-5 items-center justify-center rounded-full bg-gradient-to-br ${m.gradient} text-foreground`}
                >
                  <m.icon className="size-3" />
                </span>
                {m.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Search + categories */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search agents…"
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <FilterChip active={category === 'all'} onClick={() => setCategory('all')}>
            All
          </FilterChip>
          {categories.map((c) => (
            <FilterChip key={c} active={category === c} onClick={() => setCategory(c)}>
              {MODE_CATEGORY_LABEL[c as keyof typeof MODE_CATEGORY_LABEL] ?? c}
            </FilterChip>
          ))}
        </div>
      </div>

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
            onChat={() => startChat(mode.id, setSelectedMode)}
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
    </div>
  )
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-xs transition-colors ${
        active ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground hover:bg-muted/70'
      }`}
    >
      {children}
    </button>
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
    <Card className="flex flex-col">
      <CardContent className="flex flex-1 flex-col gap-3 py-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className={`flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${mode.gradient} text-foreground`}
          >
            <mode.icon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate font-semibold text-foreground">{mode.name}</p>
              <Badge variant="secondary">{MODE_CATEGORY_LABEL[mode.category]}</Badge>
            </div>
            <p className="truncate text-[12px] text-muted-foreground">{mode.tagline}</p>
          </div>
          {/* Only offer a toggle once the user's enabled set has hydrated — never
              flash a wrong Add/Active before /api/me resolves. */}
          {agentsLoaded ? (
            <Button
              size="sm"
              variant={enabled ? 'default' : 'outline'}
              onClick={() => onToggle(mode.id, !enabled)}
              disabled={toggling}
              className="shrink-0"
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

        {mode.suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {mode.suggestions.slice(0, 3).map((s) => (
              <button
                key={s}
                onClick={() => onChat()}
                className="rounded-full border border-border/70 bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-[var(--lagoon)]/60 hover:text-foreground"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        <div className="mt-auto flex gap-2 pt-1">
          <Button variant="secondary" size="sm" className="flex-1" onClick={onChat}>
            Chat as {mode.name}
          </Button>
          {mode.capabilities?.schedule?.schedulable && (
            <Link
              to="/agents/$agentId"
              params={{ agentId: mode.id }}
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'flex-1')}
            >
              Setup
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  )
}