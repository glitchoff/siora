/**
 * Council model picker — the model row that replaces the single-model selector
 * when the active mode is a council.
 *
 * Members are toggled, not listed with checkboxes: the count is the constraint
 * (2–4), so deselecting one makes room for another. That is Perplexity's own
 * behaviour and it reads better than a checkbox grid that silently refuses the
 * fifth pick.
 *
 * The selected model (the composer's `ModelSelector`) is the SYNTHESIZER and is
 * shown separately — it is not one of the members.
 */
import { CheckIcon, UsersIcon } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { publicModels, type SioraModel } from '#/lib/ai/model'
import { useChatStore } from '#/lib/stores/chat'
import { COUNCIL_MAX, COUNCIL_MIN } from '#/lib/modes/model-council/synthesis'

/** Free-tier models only: a member runs on every message, so Pro models here
 *  would make the cheapest council cost more than the priciest single answer.
 *  The server enforces the same gate (`prepare-request.ts`). */
const CANDIDATES: SioraModel[] = publicModels.filter((m) => (m.tier ?? 'free') === 'free')

export function CouncilModelPicker() {
  const councilModels = useChatStore((s) => s.councilModels)
  const selectedModelSlug = useChatStore((s) => s.selectedModelSlug)
  const toggleCouncilModel = useChatStore((s) => s.toggleCouncilModel)

  // Until the user picks, the council is the selected model plus the next free
  // model — a council that needs configuring before it runs is a worse default
  // than one that runs sensibly immediately.
  const members =
    councilModels.length >= COUNCIL_MIN
      ? councilModels
      : CANDIDATES.slice(0, COUNCIL_MIN).map((m) => m.value)

  const atMax = members.length >= COUNCIL_MAX

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="tap-44 flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            aria-label={`${members.length} models in the council`}
          />
        }
      >
        <UsersIcon size={14} className="shrink-0" aria-hidden />
        <span className="tabular-nums">
          {members.length} <span className="text-muted-foreground">models</span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            Council members
            <span className="ml-2 font-normal text-muted-foreground">
              {COUNCIL_MIN}–{COUNCIL_MAX}
            </span>
          </DropdownMenuLabel>
          {CANDIDATES.map((m) => {
            const on = members.includes(m.value)
            const disabled = !on && atMax
            return (
              <DropdownMenuItem
                key={m.value}
                disabled={disabled}
                onClick={() => toggleCouncilModel(m.value, { min: COUNCIL_MIN, max: COUNCIL_MAX })}
                className="gap-2"
              >
                <span className="flex-1 truncate">{m.label}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{m.provider}</span>
                {on ? <CheckIcon size={14} className="shrink-0" /> : null}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-xs leading-relaxed text-muted-foreground">
          Every member answers the full question, so a council costs roughly{' '}
          {members.length + 1}× a single reply. The model in the composer is the synthesizer.
        </p>
        <p className="px-2 pb-1.5 text-xs text-muted-foreground">
          Synthesizer: <span className="text-foreground">{selectedModelSlug}</span>
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
