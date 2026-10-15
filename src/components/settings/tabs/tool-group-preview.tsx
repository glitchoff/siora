'use client'

import { cn } from 'cn'
import {
  BrainIcon,
  ChevronDownIcon,
  CloudSunIcon,
  ListChecksIcon,
  SearchIcon,
  TerminalIcon,
} from 'lucide-react'

import type { ToolGroupStyle } from '#/lib/stores/settings'

export const TOOL_GROUP_STYLES: {
  id: ToolGroupStyle
  label: string
  blurb: string
}[] = [
  { id: 'pills', label: 'Pills', blurb: 'Per-kind count pills' },
  { id: 'rail', label: 'Rail', blurb: 'Progress bar, monospace' },
  { id: 'inline', label: 'Inline', blurb: 'No card, flows with prose' },
  { id: 'card', label: 'Card', blurb: 'Bordered panel' },
]

function Head({
  icon: Icon,
  label,
  open,
}: {
  icon: typeof SearchIcon
  label: string
  open?: boolean
}) {
  return (
    <div className="flex items-center gap-2 text-muted-foreground">
      <Icon className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-xs">{label}</span>
      {open && <ChevronDownIcon className="size-3 shrink-0 -rotate-180" />}
    </div>
  )
}

function Pills() {
  return (
    <div className="rounded-2xl border border-border/50 bg-card/20 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <SearchIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-[13px] text-foreground">
          3 steps completed
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {[
            { Icon: SearchIcon, n: 2 },
            { Icon: TerminalIcon, n: 1 },
          ].map(({ Icon, n }) => (
            <span
              key={n}
              className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-1.5 py-0.5 text-[10px] text-muted-foreground"
            >
              <Icon className="size-2.5" />
              {n}
            </span>
          ))}
        </span>
        <ChevronDownIcon className="size-3 shrink-0 text-muted-foreground -rotate-180" />
      </div>
    </div>
  )
}

function Rail() {
  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-muted/20 font-mono">
      <div className="h-0.5 w-full bg-border/60">
        <div className="h-full w-full bg-border" />
      </div>
      <div className="px-3 py-2">
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <SearchIcon className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">3 steps completed</span>
          <span className="shrink-0 tabular-nums opacity-70">3/3</span>
          <ChevronDownIcon className="size-3 shrink-0 -rotate-180" />
        </div>
      </div>
    </div>
  )
}

function Inline() {
  return (
    <div>
      <div className="flex items-center gap-2 py-1 text-muted-foreground">
        <SearchIcon className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-[11px]">3 steps completed</span>
        <ChevronDownIcon className="size-3 shrink-0 opacity-60" />
      </div>
      <div className="mt-1 space-y-1.5 border-border/60 border-l pl-3">
        {[SearchIcon, TerminalIcon, CloudSunIcon].map((Icon, i) => (
          <div key={i} className="flex items-center gap-2 text-muted-foreground">
            <Icon className="size-3 shrink-0" />
            <span className="h-2 w-24 rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </div>
  )
}

function Card() {
  return (
    <div className="rounded-2xl border border-border/50 bg-card/30 px-3 py-2.5">
      <Head icon={ListChecksIcon} label="3 steps completed" open />
      <div className="mt-2 space-y-1.5">
        {[SearchIcon, TerminalIcon, BrainIcon].map((Icon, i) => (
          <div key={i} className="flex items-center gap-2 text-muted-foreground">
            <Icon className="size-3 shrink-0" />
            <span className="h-2 w-20 rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </div>
  )
}

const PREVIEWS: Record<ToolGroupStyle, () => JSX.Element> = {
  pills: Pills,
  rail: Rail,
  inline: Inline,
  card: Card,
}

/** Static, dependency-free preview of the chosen tool-group style. */
export function ToolGroupPreview({ style }: { style: ToolGroupStyle }) {
  const Preview = PREVIEWS[style] ?? Pills
  return (
    <div className={cn('text-sm', style === 'inline' && 'py-1')}>
      <Preview />
    </div>
  )
}
