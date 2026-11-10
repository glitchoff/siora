/**
 * Mode picker for the composer.
 *
 * Perplexity-style mode pill on the left of the toolbar: solid rounded pill
 * with the agent's name and a chevron. Shows the capped roster of active
 * modes (see `#/lib/modes/registry`) and a "+" affordance to open the full
 * agents catalogue. The choice is stored in the chat store — no server
 * round-trip; the last-active mode is restored server-side when a conversation
 * is loaded.
 */
import { CheckIcon, ChevronDownIcon, Plus } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { getModeConfig, DEFAULT_MODE_ID } from '#/lib/modes/catalog'
import { useChatStore } from '#/lib/stores/chat'
import { useAgents } from '#/lib/use-user'
import { goTo } from '#/lib/router'
export function ModePicker() {
  const selectedModeId = useChatStore((s) => s.selectedModeId)
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)
  const { enabled } = useAgents()
  // The composer roster is the user's enabled agents (≤5); Siora (the default)
  // is always offered. When nothing is enabled, the list is just Siora.
  const roster = ['siora', ...enabled.filter(id => id !== 'siora')]
    .map((id) => getModeConfig(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
  const selected = getModeConfig(selectedModeId) ?? getModeConfig(DEFAULT_MODE_ID)

  if (!selected) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            data-onboarding-mode-picker
            title={`Agent: ${selected.name} — ${selected.tagline}`}
            className="tap-44 flex h-8 min-w-0 max-w-[7.5rem] cursor-pointer select-none items-center gap-1 rounded-lg border border-border bg-muted px-2 transition-colors duration-150 hover:border-[var(--lagoon)]/40 hover:bg-[var(--lagoon)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background sm:max-w-none sm:gap-2 sm:px-3.5"
          />
        }
      >
        {/* Desktop has the room, so the agent is named plainly rather than
            hidden behind an icon. The tagline rides along where there is space:
            it is what tells a newcomer that "Prototype Deployer" ships a URL
            and "Model Council" answers from several models. */}
        <span className="min-w-0 truncate text-[13px] font-medium text-foreground">
          {selected.name}
        </span>
        <span className="hidden min-w-0 truncate text-[13px] text-muted-foreground lg:inline">
          {selected.tagline}
        </span>
        <ChevronDownIcon size={14} className="shrink-0 text-muted-foreground/70" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Mode</DropdownMenuLabel>
          {roster.map((mode) => {
            const active = mode.id === selected.id
            return (
              <DropdownMenuItem
                key={mode.id}
                onClick={() => setSelectedMode(mode.id)}
                className={`flex-col items-start gap-1 py-2 ${
                  active ? 'bg-[var(--lagoon)]/10 focus:bg-[var(--lagoon)]/10' : ''
                }`}
              >
                <div className="flex w-full items-center gap-2">
                  <span className="flex-1 truncate font-medium">{mode.name}</span>
                  {active ? (
                    <CheckIcon size={14} className="shrink-0 text-[var(--lagoon)]" />
                  ) : null}
                </div>
                <p className="text-[12px] leading-snug text-muted-foreground">
                  {mode.tagline}
                </p>
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => goTo('/agents')}
          className="gap-2 py-2 text-muted-foreground"
        >
          <Plus size={14} className="shrink-0" />
          <span className="text-[13px] font-medium">Browse all modes</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
