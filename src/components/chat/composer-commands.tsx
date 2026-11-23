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
  Globe,
  LayoutGrid,
  FilePen,
  FileText,
  Files,
  Info,
  Settings,
  SquarePen,
  Download,
} from 'lucide-react'
import { uuidv7 } from 'uuidv7'
import { useCommandMenuStore } from '#/lib/stores/command-menu'
import { useChatStore } from '#/lib/stores/chat'
import { goToNewChat, goTo, goToThread } from '#/lib/router'
import { cn } from '#/lib/utils'
import { Kbd } from '#/components/ui/kbd'

type ComposerCommandGroup = 'actions' | 'navigate'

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
  navigate: 'Go to',
}

const SLASH_QUERY_MAX = 20

/**
 * The Browser agent's id. `/browse` selects it rather than inventing a second
 * way to reach a mode — the picker, this command and a thread's stored modeId
 * all end at the same `selectedModeId`, so there is one path to the agent, not
 * two. Kept as a literal, not an import: this file is in the client bundle and
 * `#/lib/modes/catalog` would drag the mode graph in with it.
 */
const BROWSER_MODE_ID = 'browser'

interface BuildArgs {
  closeMenu: () => void
}

function buildCommands({ closeMenu }: BuildArgs): ComposerCommand[] {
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
    {
      id: 'docs',
      label: 'Make a doc',
      description: 'Turn this into a living document you can edit, comment on and export',
      group: 'actions',
      icon: FileText,
      keywords: ['docs', 'doc', 'document', 'note', 'notes', 'write up', 'memo', 'report', 'spec', 'guide', 'plan', 'resume'],
      slash: '/docs',
      run: () => {
        // `/docs` seeds the instruction and leaves the rest of the line as the
        // topic, so `/docs a one-page pitch for Siora` becomes a document
        // request. The model makes the note; nothing is created client-side.
        closeMenu()
      },
    },
    {
      id: 'browse',
      label: 'Browse a page',
      description: 'Open a real URL in a headless browser — text, tables, screenshots',
      group: 'actions',
      icon: Globe,
      keywords: ['browse', 'browser', 'open', 'url', 'page', 'screenshot', 'scrape', 'visit'],
      slash: '/browse',
      active: useChatStore.getState().selectedModeId === BROWSER_MODE_ID,
      run: () => {
        // `/browse` selects the agent; the rest of the line stays as the
        // instruction, so `/browse stripe.com/pricing` becomes a Browser turn
        // about that URL. The slash range is removed by the caller before this
        // runs, so the composer already holds only the instruction.
        useChatStore.getState().setSelectedMode(BROWSER_MODE_ID)
        closeMenu()
      },
    },
  ]

  // Export only makes sense inside a thread, and only once it has messages —
  // offering it on the new-chat screen would open a dialog with nothing in it.
  const { currentId, currentMessages } = useChatStore.getState()
  if (currentId && currentMessages.length > 0) {
    commands.push({
      id: 'export-chat',
      label: 'Export chat',
      description: 'Download this conversation as Markdown',
      group: 'actions',
      icon: Download,
      keywords: ['export', 'download', 'save', 'markdown', 'md', 'copy'],
      slash: '/export',
      run: () => {
        closeMenu()
        useChatStore.getState().setExportOpen(true)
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
    { id: 'notes', label: 'Notes', href: '/notes', icon: FileText, keywords: ['notes', 'docs', 'documents', 'library', 'memos'] },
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
  const close = useCommandMenuStore((s) => s.close)
  // Subscribed, not read via getState: `buildCommands` decides whether `/export`
  // exists from these, so the list must rebuild when a thread loads or empties.
  const currentId = useChatStore((s) => s.currentId)
  const hasMessages = useChatStore((s) => s.currentMessages.length > 0)
  // Subscribed so `/browse` redraws its tick when the mode changes.
  const selectedModeId = useChatStore((s) => s.selectedModeId)

  return useMemo(
    () => buildCommands({ closeMenu: close }),
    [close, currentId, hasMessages, selectedModeId],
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
  confirmedId,
  onHover,
  onPick,
  showGroups,
  idPrefix = '',
}: {
  items: ComposerCommand[]
  selectedId?: string
  /** The row Enter has already confirmed once — drawn as chosen, not highlighted. */
  confirmedId?: string | null
  onHover: (id: string) => void
  onPick: (command: ComposerCommand) => void
  showGroups: boolean
  idPrefix?: string
}) {
  return (
    <div className="flex flex-col gap-0.5">
      {buildRows(items, showGroups).map(({ key, header, cmd }) => {
        const selected = cmd.id === selectedId
        const confirmed = cmd.id === confirmedId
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
              // A confirmed row is one Enter away from acting, so screen readers
              // must say so — the visual ring alone would hide the extra step.
              aria-describedby={confirmed ? `${idPrefix}${cmd.id}-confirm` : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => onHover(cmd.id)}
              onClick={() => onPick(cmd)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                confirmed
                  ? 'bg-primary/10 ring-1 ring-inset ring-primary/40'
                  : selected
                    ? 'bg-muted'
                    : 'hover:bg-muted/60',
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
                {/* A confirmed row replaces its description with the nudge, so
                    the thing Enter is about to do is stated in the row itself —
                    not only in the footer, where it is easy to miss. */}
                {confirmed ? (
                  <span
                    id={`${idPrefix}${cmd.id}-confirm`}
                    className="block truncate text-[11px] font-medium text-primary"
                  >
                    Press Enter again to run
                  </span>
                ) : cmd.description ? (
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {cmd.description}
                  </span>
                ) : null}
              </span>
              {cmd.active ? (
                <Check className="size-3.5 shrink-0 text-primary stroke-[3]" />
              ) : confirmed ? (
                <Kbd className="shrink-0">&crarr;&crarr;</Kbd>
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
  /**
   * The row the user has already pressed Enter on once.
   *
   * **Two Enters to run.** The composer menu opens while you are still typing a
   * message that happens to start with `/`, so a single Enter firing a
   * navigation would hijack a send. The first Enter confirms the row (it stops
   * being a highlight and becomes a chosen action), the second runs it. Any
   * change to the query, the arrows, or Escape drops the confirmation.
   *
   * The top command bar (`⌘K`) does NOT do this: it is opened deliberately, so
   * there a single Enter runs.
   */
  const [confirmedId, setConfirmedId] = useState<string | null>(null)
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
    // A different query is a different list — never carry a confirmation across.
    if (confirmedId !== null) setConfirmedId(null)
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
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const delta = e.key === 'ArrowDown' ? 1 : -1
        setIndex(
          (i) => (Math.min(i, filtered.length - 1) + delta + filtered.length) % filtered.length,
        )
        // Moving to a different row cancels any confirmation.
        setConfirmedId(null)
        return true
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        const cmd = filtered[Math.min(index, filtered.length - 1)]
        if (!cmd || !range) return true
        // First Enter on this row: confirm. Second: run.
        if (confirmedId !== cmd.id) {
          setConfirmedId(cmd.id)
          return true
        }
        setConfirmedId(null)
        onPick(cmd, range)
        return true
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        // Escape backs out of a confirmation before it closes the menu, so a
        // stray Enter does not force you to retype the command.
        if (confirmedId !== null) {
          setConfirmedId(null)
          return true
        }
        onDismiss(range)
        return true
      }
      return false
    },
  }))

  if (!isOpen || filtered.length === 0) return null

  const confirmedLabel = confirmedId
    ? filtered.find((c) => c.id === confirmedId)?.label
    : null

  return (
    <div
      className="absolute bottom-full left-0 z-30 mb-2 w-[min(24rem,calc(100vw-2.5rem))] rounded-lg border border-border/40 bg-popover text-popover-foreground shadow-xl backdrop-blur-md p-1.5 animate-in fade-in-0 slide-in-from-bottom-1 zoom-in-95 duration-150"
      onMouseDown={(e) => e.preventDefault()}
    >
      {/* Announced, not focused: focus stays in the textarea, so the confirmation
          reaches screen readers without interrupting typing. */}
      <p aria-live="polite" className="sr-only">
        {confirmedLabel
          ? `${confirmedLabel} selected. Press Enter again to run.`
          : `${filtered.length} commands.`}
      </p>
      <div
        ref={listRef}
        // Capped so the menu can never climb into the greeting above the
        // composer. It sits anchored to the composer's top edge, and at 40vh on a
        // tall window it covered the headline — "…hread, Abhay?" showed through
        // behind the list. 18rem still fits ~6 rows; the rest scrolls.
        className="max-h-[min(18rem,32vh)] overflow-y-auto thin-scrollbar"
        role="listbox"
        aria-label="Command suggestions"
        // The slash menu renders rows with bare ids (no prefix), so this must
        // match them exactly — a prefixed value would point at no element.
        aria-activedescendant={selectedId ?? undefined}
      >
        <CommandList
          items={filtered}
          selectedId={selectedId}
          confirmedId={confirmedId}
          onHover={(id) => {
            setIndex(filtered.findIndex((c) => c.id === id))
            setConfirmedId(null)
          }}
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
        {/* The hint follows the state: a confirmed row says what Enter will now
            do, so the second press is never a surprise. */}
        <span className="inline-flex items-center gap-1">
          <Kbd>&crarr;</Kbd> {confirmedId ? 'run' : 'select'}
        </span>
        <span className="inline-flex items-center gap-1">
          <Kbd>esc</Kbd> {confirmedId ? 'back' : 'close'}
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