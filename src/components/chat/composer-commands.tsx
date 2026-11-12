"use client"

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Check,
  Search,
  History,
  GitBranchMinus,
  LayoutGrid,
  FilePen,
  Files,
  Info,
  Settings,
  SquarePen,
} from 'lucide-react'
import { uuidv7 } from 'uuidv7'
import { sourceConfig, type Source } from '#/lib/tools/group-config'
import { useSourceStore } from '#/lib/stores/source'
import { useCommandMenuStore } from '#/lib/stores/command-menu'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { useUser } from '#/lib/use-user'
import { goToNewChat, goTo, goToThread } from '#/lib/router'
import { sourceIcons } from '#/components/chat/source-visuals'
import { cn } from '#/lib/utils'
import { Kbd } from '#/components/ui/kbd'

type ComposerCommandGroup = 'actions' | 'sources' | 'navigate'

export interface ComposerCommand {
  id: string
  label: string
  description?: string
  group: ComposerCommandGroup
  icon: React.ComponentType<{ className?: string }>
  iconClassName?: string
  keywords: string[]
  slash?: string
  active?: boolean
  run: () => void
}

const GROUP_LABELS: Record<ComposerCommandGroup, string> = {
  actions: 'Actions',
  sources: 'Sources',
  navigate: 'Go to',
}

/**
 * Data sources offered in the command menu. `sandbox` is absent on purpose: it
 * is compute, not a source, and lives on its own row in the `+` menu instead
 * (see `chat-tools-popover.tsx`).
 */
const ALL_SOURCES: Source[] = [
  'web',
  'academic',
  'code',
  'entertainment',
  'sports',
  'crypto',
]

const SLASH_QUERY_MAX = 20

interface BuildArgs {
  isAnon: boolean
  sources: Source[]
  toggleSource: (source: Source) => void
  openAuthModal: () => void
  closeMenu: () => void
}

function buildCommands({
  isAnon,
  sources,
  toggleSource,
  openAuthModal,
  closeMenu,
}: BuildArgs): ComposerCommand[] {
  const commands: ComposerCommand[] = [
    {
      id: 'new-chat',
      label: 'New chat',
      description: 'Start a fresh conversation',
      group: 'actions',
      icon: SquarePen,
      keywords: ['new', 'chat', 'compose', 'start'],
      slash: '/new',
      run: () => {
        closeMenu()
        goToNewChat()
      },
    },
  ]

  for (const source of ALL_SOURCES) {
    const config = sourceConfig[source]
    const locked = isAnon && source !== 'web'
    commands.push({
      id: `source-${source}`,
      label: config.label,
      description: isAnon && source === 'web' ? 'Always on for guests' : config.description,
      group: 'sources',
      icon: sourceIcons[source],
      keywords: [source, 'source', 'toggle', 'search', ...config.label.toLowerCase().split(/\s+/)],
      slash: `/${source}`,
      active: sources.includes(source),
      run: () => {
        if (locked || (isAnon && source === 'web')) {
          if (locked) openAuthModal()
          closeMenu()
          return
        }
        toggleSource(source)
        closeMenu()
      },
    })
  }

  const destinations: {
    id: string
    label: string
    href: string
    icon: React.ComponentType<{ className?: string }>
    keywords: string[]
  }[] = [
    { id: 'chats', label: 'Chats', href: '/chats', icon: History, keywords: ['chats', 'history', 'threads', 'conversations'] },
    { id: 'agents', label: 'Agents', href: '/agents', icon: GitBranchMinus, keywords: ['agents', 'personas', 'assistants'] },
    { id: 'apps', label: 'Apps', href: '/apps', icon: LayoutGrid, keywords: ['apps', 'mcp', 'integrations', 'connections'] },
    { id: 'skills', label: 'Skills', href: '/skills', icon: FilePen, keywords: ['skills', 'sandbox', 'abilities'] },
    { id: 'uploads', label: 'Uploads', href: '/files', icon: Files, keywords: ['uploads', 'files', 'attachments'] },
    { id: 'settings', label: 'Settings', href: '/settings', icon: Settings, keywords: ['settings', 'preferences', 'options'] },
    { id: 'about', label: 'About Siora', href: '/about', icon: Info, keywords: ['about', 'landing', 'features', 'what is', 'siora', 'models'] },
  ]
  for (const dest of destinations) {
    commands.push({
      id: `goto-${dest.id}`,
      label: dest.label,
      group: 'navigate',
      icon: dest.icon,
      keywords: ['go', 'to', 'open', ...dest.keywords],
      slash: `/${dest.id === 'uploads' ? 'uploads' : dest.id}`,
      run: () => {
        closeMenu()
        goTo(dest.href)
      },
    })
  }

  return commands
}

export function useComposerCommands(): ComposerCommand[] {
  const { user } = useUser()
  const { open: openAuthModal } = useAuthModal()
  const sources = useSourceStore((s) => s.sources)
  const toggleSource = useSourceStore((s) => s.toggleSource)
  const close = useCommandMenuStore((s) => s.close)

  return useMemo(
    () =>
      buildCommands({
        isAnon: !!user?.anon,
        sources,
        toggleSource,
        openAuthModal,
        closeMenu: close,
      }),
    [user?.anon, sources, toggleSource, openAuthModal, close],
  )
}

export function fuzzyScore(query: string, target: string): number | null {
  if (!query) return 0
  const q = query.toLowerCase()
  const t = target.toLowerCase()
  let qi = 0
  let score = 0
  let run = 0
  let prev = -2
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      run = ti === prev + 1 ? run + 1 : 1
      const wordStart = ti === 0 || t[ti - 1] === ' ' || t[ti - 1] === '/'
      score += 6 + run * 4 + (wordStart ? 8 : 0)
      prev = ti
      qi++
    } else {
      score -= 1
    }
  }
  return qi === q.length ? score : null
}

export function filterCommands(commands: ComposerCommand[], rawQuery: string): ComposerCommand[] {
  const query = rawQuery.replace(/^\//, '').trim()
  if (!query) return commands
  const scored: { cmd: ComposerCommand; score: number }[] = []
  for (const cmd of commands) {
    let best: number | null = null
    const targets = [cmd.label, cmd.slash ?? '', ...cmd.keywords]
    for (const target of targets) {
      const s = fuzzyScore(query, target)
      if (s !== null && (best === null || s > best)) best = s
    }
    if (best !== null) scored.push({ cmd, score: best })
  }
  return scored.sort((a, b) => b.score - a.score).map((e) => e.cmd)
}

export function getSlashRange(
  input: string,
  cursorPosition: number,
): { start: number; end: number } | null {
  const end = Math.min(cursorPosition, input.length)
  const start = input.lastIndexOf('/', end - 1)
  if (start < 0) return null
  return { start, end }
}

export function getSlashQuery(
  input: string,
  cursorPosition: number,
): string | null {
  const range = getSlashRange(input, cursorPosition)
  if (!range) return null
  return input.slice(range.start + 1, range.end)
}

function buildRows(
  items: ComposerCommand[],
  showGroups: boolean,
): { key: string; header?: string; cmd: ComposerCommand }[] {
  const rows: { key: string; header?: string; cmd: ComposerCommand }[] = []
  let lastGroup: ComposerCommandGroup | null = null
  for (const cmd of items) {
    if (showGroups && cmd.group !== lastGroup) {
      lastGroup = cmd.group
      rows.push({ key: `header-${cmd.id}`, header: GROUP_LABELS[cmd.group], cmd })
    } else {
      rows.push({ key: cmd.id, cmd })
    }
  }
  return rows
}

function CommandList({
  items,
  selectedId,
  onHover,
  onPick,
  showGroups,
  idPrefix = '',
}: {
  items: ComposerCommand[]
  selectedId?: string
  onHover: (id: string) => void
  onPick: (command: ComposerCommand) => void
  showGroups: boolean
  idPrefix?: string
}) {
  return (
    <div className="flex flex-col gap-0.5">
      {buildRows(items, showGroups).map(({ key, header, cmd }) => {
        const selected = cmd.id === selectedId
        return (
          <React.Fragment key={key}>
            {header && (
              <p className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60">
                {header}
              </p>
            )}
            <button
              type="button"
              ref={(el) => {
                if (selected) el?.scrollIntoView({ block: 'nearest' })
              }}
              id={`${idPrefix}${cmd.id}`}
              role="option"
              aria-selected={selected}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => onHover(cmd.id)}
              onClick={() => onPick(cmd)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors cursor-pointer',
                selected ? 'bg-muted' : 'hover:bg-muted/60',
              )}
            >
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-lg border border-border/40 bg-background/60',
                  cmd.iconClassName,
                )}
              >
                <cmd.icon className="size-3.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-foreground">
                  {cmd.label}
                </span>
                {cmd.description && (
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {cmd.description}
                  </span>
                )}
              </span>
              {cmd.active ? (
                <Check className="size-3.5 shrink-0 text-primary stroke-[3]" />
              ) : cmd.slash ? (
                <Kbd className="shrink-0">{cmd.slash}</Kbd>
              ) : null}
            </button>
          </React.Fragment>
        )
      })}
    </div>
  )
}

function AskSioraRow({ text, onPick }: { text: string; onPick: (text: string) => void }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onPick(text)}
      className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors cursor-pointer hover:bg-muted/60"
      id="command-bar-ask"
      role="option"
      aria-selected="true"
    >
      <span className="flex size-6 shrink-0 items-center justify-center rounded-lg border border-border/40 bg-background/60">
        <SquarePen className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-foreground">
          siora <span className="text-muted-foreground">{text}</span>
        </span>
        <span className="block truncate text-[11px] text-muted-foreground">
          Start a new chat with this
        </span>
      </span>
      <Kbd className="shrink-0">&crarr;</Kbd>
    </button>
  )
}

export interface ComposerSlashHandle {
  handleKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => boolean
}

export const ComposerSlashMenu = forwardRef<
  ComposerSlashHandle,
  {
    input: string
    cursorPosition?: number
    focused: boolean
    onPick: (cmd: ComposerCommand, range: { start: number; end: number }) => void
    onDismiss: (range: { start: number; end: number } | null) => void
    /**
     * Reports whether the menu is showing. The menu is anchored to the composer's
     * top edge and grows upward, so the page lifts the composer while it is open
     * to leave room above it — otherwise a long list ran off the top of the
     * screen and the first rows were unreachable.
     */
    onOpenChange?: (open: boolean) => void
  }
>(function ComposerSlashMenu(
  { input, cursorPosition, focused, onPick, onDismiss, onOpenChange },
  ref,
) {
  const commands = useComposerCommands()
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const range = useMemo(
    () => getSlashRange(input, cursorPosition ?? input.length),
    [input, cursorPosition],
  )
  const query = range ? input.slice(range.start + 1, range.end) : null
  const queryIsCommandSized = query !== null && query.length <= SLASH_QUERY_MAX
  const spaceInQuery = query !== null && /\s/.test(query)
  const isOpen = query !== null && focused && queryIsCommandSized && !spaceInQuery
  const filtered = useMemo(() => filterCommands(commands, query ?? ''), [commands, query])
  const selectedIndex = Math.min(index, filtered.length - 1)
  const selectedId = filtered[selectedIndex]?.id

  const [prevQuery, setPrevQuery] = useState(query)
  if (prevQuery !== query) {
    setPrevQuery(query)
    setIndex(0)
  }

  // Tell the page when the menu is showing so it can make room. Only fires on a
  // real transition, so it does not re-render the composer on every keystroke.
  const visible = isOpen && filtered.length > 0
  const [prevVisible, setPrevVisible] = useState(visible)
  if (prevVisible !== visible) {
    setPrevVisible(visible)
    onOpenChange?.(visible)
  }

  useImperativeHandle(ref, () => ({
    handleKeyDown(e) {
      if (!isOpen || filtered.length === 0) return false
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setIndex((i) => (Math.min(i, filtered.length - 1) + 1) % filtered.length)
        return true
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setIndex((i) => (Math.min(i, filtered.length - 1) - 1 + filtered.length) % filtered.length)
        return true
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        const cmd = filtered[Math.min(index, filtered.length - 1)]
        if (cmd && range) onPick(cmd, range)
        return true
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        onDismiss(range)
        return true
      }
      return false
    },
  }))

  if (!isOpen || filtered.length === 0) return null

  return (
    <div
      className="absolute bottom-full left-0 z-30 mb-2 w-[min(24rem,calc(100vw-2.5rem))] rounded-lg border border-border/40 bg-popover text-popover-foreground shadow-xl backdrop-blur-md p-1.5 animate-in fade-in-0 slide-in-from-bottom-1 zoom-in-95 duration-150"
      onMouseDown={(e) => e.preventDefault()}
    >
      <div
        ref={listRef}
        // Capped so the menu can never climb into the greeting above the
        // composer. It sits anchored to the composer's top edge, and at 40vh on a
        // tall window it covered the headline — "…hread, Abhay?" showed through
        // behind the list. 18rem still fits ~6 rows; the rest scrolls.
        className="max-h-[min(18rem,32vh)] overflow-y-auto thin-scrollbar"
        role="listbox"
        aria-label="Command suggestions"
      >
        <CommandList
          items={filtered}
          selectedId={selectedId}
          onHover={(id) => setIndex(filtered.findIndex((c) => c.id === id))}
          onPick={(cmd) => {
            if (range) onPick(cmd, range)
          }}
          showGroups={false}
        />
      </div>
      <div className="flex items-center gap-3 border-t border-border/40 px-2.5 pt-1.5 pb-0.5 text-[10px] text-muted-foreground/70 select-none">
        <span className="inline-flex items-center gap-1">
          <Kbd>&uarr;&darr;</Kbd> navigate
        </span>
        <span className="inline-flex items-center gap-1">
          <Kbd>&crarr;</Kbd> run
        </span>
        <span className="inline-flex items-center gap-1">
          <Kbd>esc</Kbd> close
        </span>
      </div>
    </div>
  )
})

export function CommandBar() {
  const isOpen = useCommandMenuStore((s) => s.isOpen)
  const close = useCommandMenuStore((s) => s.close)
  const commands = useComposerCommands()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const filtered = useMemo(() => filterCommands(commands, query), [commands, query])
  const selectedIndex = Math.min(index, filtered.length - 1)
  const selectedId = filtered[selectedIndex]?.id

  const askText = query.trim()
  const showAsk = askText.length > 0 && filtered.length === 0

  const activeOptionId = showAsk
    ? 'command-bar-ask'
    : selectedId
      ? `command-bar-opt-${selectedId}`
      : undefined

  const startThreadWithText = useCallback(
    (text: string) => {
      close()
      const id = uuidv7()
      const title = text.length > 50 ? `${text.slice(0, 47)}...` : text
      goToThread({ threadId: id, title, pendingMessage: { text } })
    },
    [close],
  )

  const [prevOpen, setPrevOpen] = useState(isOpen)
  if (prevOpen !== isOpen) {
    setPrevOpen(isOpen)
    setQuery('')
    setIndex(0)
  }

  useEffect(() => {
    if (!isOpen) return
    const frame = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [isOpen])

  const pick = (cmd: ComposerCommand) => {
    close()
    cmd.run()
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-label="Command bar"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          close()
        } else if (e.key === 'ArrowDown') {
          e.preventDefault()
          setIndex((i) => (filtered.length ? (Math.min(i, filtered.length - 1) + 1) % filtered.length : 0))
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          setIndex((i) => (filtered.length ? (Math.min(i, filtered.length - 1) - 1 + filtered.length) % filtered.length : 0))
        } else if (e.key === 'Enter') {
          e.preventDefault()
          if (showAsk) {
            startThreadWithText(askText)
            return
          }
          const cmd = filtered[Math.min(index, filtered.length - 1)]
          if (cmd) pick(cmd)
        }
      }}
    >
      <div
        className="absolute inset-0 bg-background/40 backdrop-blur-[2px]"
        onClick={close}
        aria-hidden
      />
      <div className="absolute left-1/2 top-[12vh] w-[min(38rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-lg border border-border/50 bg-popover text-popover-foreground shadow-2xl animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 duration-150">
        <div className="flex items-center gap-2.5 border-b border-border/40 px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setIndex(0)
            }}
            placeholder="Type a command."
            role="combobox"
            aria-expanded="true"
            aria-controls="command-bar-results"
            aria-activedescendant={activeOptionId}
            aria-label="Search commands"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
          />
          <Kbd>esc</Kbd>
        </div>
        <div
          className="max-h-[min(26rem,55vh)] overflow-y-auto thin-scrollbar p-1.5"
          role="listbox"
          id="command-bar-results"
          aria-label="Commands"
        >
          {showAsk ? (
            <AskSioraRow text={askText} onPick={startThreadWithText} />
          ) : (
            <CommandList
              items={filtered}
              selectedId={selectedId}
              onHover={(id) => setIndex(filtered.findIndex((c) => c.id === id))}
              onPick={pick}
              showGroups
              idPrefix="command-bar-opt-"
            />
          )}
        </div>
      </div>
    </div>
  )
}