/**
 * Mode picker for the composer.
 *
 * Shows the capped roster of active modes (see `#/lib/modes/registry`) and a
 * "+" affordance to open the full agents catalogue. The choice is stored in
 * the chat store — no server round-trip; the last-active mode is restored
 * server-side when a conversation is loaded.
 */
import { CheckIcon, ChevronDownIcon, Plus } from 'lucide-react'
import { Button } from '#/components/ui/button'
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
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 min-w-0 gap-1.5 rounded-full px-2 text-[13px] font-normal text-muted-foreground hover:bg-accent/50 hover:text-foreground"
            data-onboarding-mode-picker
          />
        }
      >
        <span
          aria-hidden
          className={`size-2.5 shrink-0 rounded-full bg-gradient-to-br ${selected.gradient}`}
        />
        <span className="max-w-[8rem] truncate">{selected.name}</span>
        <ChevronDownIcon size={13} className="shrink-0 opacity-60" aria-hidden />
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
                className="flex-col items-start gap-1 py-2"
              >
                <div className="flex w-full items-center gap-2">
                  <span
                    aria-hidden
                    className={
                      'size-4 shrink-0 rounded-full bg-gradient-to-br ' + mode.gradient
                    }
                  />
                  <span className="flex-1 truncate font-medium">{mode.name}</span>
                  {active ? <CheckIcon size={14} className="shrink-0" /> : null}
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