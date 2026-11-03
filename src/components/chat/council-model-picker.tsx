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
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '#/components/ui/drawer'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { publicModels, type SioraModel } from '#/lib/ai/model'
import { useIsMobile } from '#/hooks/use-mobile'
import { useChatStore } from '#/lib/stores/chat'
import { COUNCIL_MAX, COUNCIL_MIN } from '#/lib/modes/model-council/synthesis'

/** Free-tier models only: a member runs on every message, so Pro models here
 *  would make the cheapest council cost more than the priciest single answer.
 *  The server enforces the same gate (`prepare-request.ts`). */
const CANDIDATES: SioraModel[] = publicModels.filter((m) => (m.tier ?? 'free') === 'free')

export function CouncilModelPicker({ floating = false }: { floating?: boolean }) {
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
  const isMobile = useIsMobile()

  const trigger = (
    <button
      type="button"
      className={
        floating
          ? // Matches the scroll-to-bottom pill: centred above the composer,
            // outlined, sized to its content so the member count is readable.
            'tap-44 flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs text-foreground shadow-xs transition-colors hover:bg-muted'
          : 'tap-44 flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
      }
      aria-label={`${members.length} models in the council`}
    >
      <UsersIcon size={floating ? 13 : 14} className="shrink-0" aria-hidden />
      <span className="tabular-nums">
        {members.length} <span className={floating ? '' : 'text-muted-foreground'}>models</span>
      </span>
    </button>
  )

  /* The member list, shared by both containers. */
  const list = (
    <>
      {CANDIDATES.map((m) => {
        const on = members.includes(m.value)
        const disabled = !on && atMax
        return (
          <button
            key={m.value}
            type="button"
            disabled={disabled}
            onClick={() => toggleCouncilModel(m.value, { min: COUNCIL_MIN, max: COUNCIL_MAX })}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-sm transition-colors hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <span className="flex-1 truncate">{m.label}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{m.provider}</span>
            {on ? <CheckIcon size={14} className="shrink-0" /> : null}
          </button>
        )
      })}
      <p className="mt-1 px-2.5 py-1.5 text-xs leading-relaxed text-muted-foreground">
        Every member answers the full question, so a council costs roughly{' '}
        {members.length + 1}× a single reply.
      </p>
      <p className="px-2.5 pb-1.5 text-xs text-muted-foreground">
        Synthesizer: <span className="text-foreground">{selectedModelSlug}</span>
      </p>
    </>
  )

  /* Mobile: a sheet rising above the composer. A dropdown here lands over the
     transcript and fights the on-screen keyboard; the model picker already
     uses this shape, so the two read the same. */
  if (isMobile) {
    return (
      <Drawer>
        <DrawerTrigger render={trigger} />
        <DrawerContent className="flex max-h-[70dvh] flex-col rounded-t-2xl bg-popover p-0">
          <DrawerHeader className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
            <DrawerTitle className="text-sm font-medium">Council members</DrawerTitle>
            <span className="text-xs tabular-nums text-muted-foreground">
              {members.length} of {COUNCIL_MAX}
            </span>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">{list}</div>
        </DrawerContent>
      </Drawer>
    )
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            Council members
            <span className="ml-2 font-normal text-muted-foreground">
              {COUNCIL_MIN}–{COUNCIL_MAX}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <div className="px-1 pb-1">{list}</div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
