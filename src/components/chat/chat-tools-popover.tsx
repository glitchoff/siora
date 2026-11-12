"use client"

/**
 * The composer's `+` menu: what the model may reach (sources, connections) and
 * how it thinks (mode, reasoning). Desktop opens it as a popover beside the
 * composer; mobile opens it as a small sheet above it. Both render the same
 * `Menu` so the two cannot drift apart.
 *
 * Active state is one mark everywhere — a hairline on the row's left edge and
 * one surface step. Nothing else is coloured, so the accent stays a reading
 * rather than decoration.
 */
import React, { useState, useEffect } from 'react'
import { useSourceStore } from '#/lib/stores/source'
import { useChatStore } from '#/lib/stores/chat'
import { getModelBySlug, getModelVariants, publicModels, DEFAULT_MODEL_SLUG } from '#/lib/ai/model'
import { useUser, useAgents } from '#/lib/use-user'
import { getModeConfig } from '#/lib/modes/catalog'
import { useAuthModal } from '#/lib/stores/auth-modal'
import type { Source } from '#/lib/tools/group-config'
import { sourceConfig } from '#/lib/tools/group-config'
import { cn } from '#/lib/utils'
import {
  Plus,
  ImageIcon,
  Settings,
  ChevronRight,
  LayoutGrid,
  Globe,
  Check,
  ArrowLeft,
  ArrowRight,
  Lock,
  Layers,
  Brain,
  TerminalSquare,
} from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '#/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import { Switch } from '#/components/ui/switch'
import { ScrollArea } from '#/components/ui/scroll-area'
import { useMcpStore } from '#/lib/mcp/store'
import { ReasoningVariantsList } from '#/components/chat/reasoning-variants-list'
import { Kbd } from '#/components/ui/kbd'
import { sourceIcons } from '#/components/chat/source-visuals'
import { goTo } from '#/lib/router'

interface ChatToolsPopoverProps {
  fileInputRef: React.RefObject<HTMLInputElement | null>
  fileOnly?: boolean
  /** Show the + trigger button (left side). */
  showPlus?: boolean
  /** Show the sources badge pill (right side). */
  showBadge?: boolean
}

const XIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
)

const RedditIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
    <path d="M24 11.5c0-1.65-1.35-3-3-3-.96 0-1.86.48-2.42 1.24-1.64-1-3.85-1.64-6.29-1.72l1.3-4.14 4.23.9c.04.97.84 1.76 1.83 1.76 1.02 0 1.85-.83 1.85-1.85S18.88 3 17.85 3c-.89 0-1.63.63-1.8 1.48l-4.73-1c-.22-.05-.44.09-.5.31l-1.5 4.77C6.88 7.64 4.67 8.28 3.03 9.28c-.56-.76-1.46-1.24-2.42-1.24-1.65 0-3 1.35-3 3 0 1.07.57 2.01 1.43 2.54-.03.24-.05.48-.05.72 0 3.59 4.24 6.5 9.45 6.5 5.21 0 9.45-2.91 9.45-6.5 0-.24-.02-.48-.05-.72.86-.53 1.43-1.47 1.43-2.54zm-18.75 2c-.69 0-1.25-.56-1.25-1.25s.56-1.25 1.25-1.25 1.25.56 1.25 1.25-.56 1.25-1.25 1.25zm9.5 3.5c-1.39 1.39-4.04 1.5-4.5 1.5s-3.11-.11-4.5-1.5c-.19-.19-.19-.51 0-.7.19-.19.51-.19.7 0 1.12 1.12 3.28 1.2 3.8 1.2s2.68-.08 3.8-1.2c.19-.19.51-.19.7 0 .19.19.51.19.7 0zm-.75-4.75c-.69 0-1.25-.56-1.25-1.25s.56-1.25 1.25-1.25 1.25.56 1.25 1.25-.56 1.25-1.25 1.25z" />
  </svg>
)

const GithubIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
)

const LineChart = (props: React.SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M3 3v18h18" />
    <path d="M7 16l4-8 4 4 4-6" />
  </svg>
)

interface ComingSoonItem {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
}

const comingSoonList: ComingSoonItem[] = [
  { id: 'x', label: 'X', icon: XIcon },
  { id: 'stocks', label: 'Stocks', icon: LineChart },
  { id: 'reddit', label: 'Reddit', icon: RedditIcon },
  { id: 'github', label: 'GitHub', icon: GithubIcon },
  { id: 'prediction', label: 'Prediction', icon: LineChart },
]

/**
 * Data sources — things the model reaches out to for information.
 *
 * `sandbox` is deliberately absent: it is compute, not a source, so it gets its
 * own row in the menu root rather than sitting in this list as if it were
 * another place to search. It is still a `Source` in the tool config and still
 * resolves to tools; only its presentation differs.
 */
const allSources: Source[] = [
  'web',
  'academic',
  'code',
  'entertainment',
  'sports',
  'crypto',
]

/* -------------------------------------------------------------------------
 * Row primitives. One height, one padding, one icon column, one radius, so a
 * source row, a menu row and a mode row read as the same list.
 * ---------------------------------------------------------------------- */

const ROW =
  'relative flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-[13px] transition-colors duration-150'

/** The one active mark: a hairline on the left edge, inset to the row. */
function ActiveRail() {
  return (
    <span
      aria-hidden
      className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-primary"
    />
  )
}

/** Fixed 20px column so every label starts on the same x. */
function RowIcon({ icon: Icon }: { icon: React.ComponentType<{ className?: string }> }) {
  return (
    <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
      <Icon className="size-4" />
    </span>
  )
}

/** A row that opens a sub-panel. `value` is the current setting, shown quietly. */
function NavRow({
  icon,
  label,
  value,
  active,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value?: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        ROW,
        'cursor-pointer',
        active ? 'bg-muted text-foreground' : 'text-foreground hover:bg-muted/60',
      )}
    >
      {active ? <ActiveRail /> : null}
      <RowIcon icon={icon} />
      <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      {value ? (
        <span className="max-w-[8rem] shrink-0 truncate text-xs text-muted-foreground">{value}</span>
      ) : null}
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  )
}

/** Sub-panel header: back arrow, title, optional count. */
function PanelHeader({
  title,
  count,
  onBack,
}: {
  title: string
  count?: number
  onBack: () => void
}) {
  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-border px-1 py-1">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
      </button>
      <span className="text-[13px] font-medium">{title}</span>
      {count !== undefined && count > 0 ? (
        <span className="ml-auto pr-2 text-xs tabular-nums text-muted-foreground">{count}</span>
      ) : null}
    </div>
  )
}

/* ---------------------------------------------------------------------- */

function SourceCheckboxList({
  sources,
  onChange,
  isAnon = false,
  readOnly = false,
}: {
  sources: Source[]
  onChange: (sources: Source[]) => void
  className?: string
  isAnon?: boolean
  /**
   * A thread's sources are frozen at creation, so its list is shown but not
   * editable — toggling would change nothing (admission reads the frozen set)
   * and would misrepresent what the conversation actually used.
   */
  readOnly?: boolean
}) {
  const { open: openAuthModal } = useAuthModal()

  return (
    <div className="flex flex-col gap-0.5">
      {allSources.map((source) => {
        const config = sourceConfig[source]
        const Icon = sourceIcons[source]
        const anonAllowed = source === 'web'
        const locked = isAnon && !anonAllowed

        if (locked) {
          return (
            <button
              key={source}
              type="button"
              onClick={openAuthModal}
              title="Sign in to enable"
              className={cn(ROW, 'cursor-pointer text-muted-foreground hover:bg-muted/60')}
            >
              <RowIcon icon={Icon} />
              <span className="min-w-0 flex-1 truncate">{config.label}</span>
              <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          )
        }

        const isSelected = sources.includes(source)
        const canToggle = !isAnon && !readOnly
        return (
          <button
            key={source}
            type="button"
            role="checkbox"
            aria-checked={isSelected}
            disabled={!canToggle}
            onClick={() =>
              canToggle &&
              onChange(isSelected ? sources.filter((s) => s !== source) : [...sources, source])
            }
            title={readOnly ? 'Fixed for this chat — start a new chat to change it' : config.description}
            className={cn(
              ROW,
              canToggle ? 'cursor-pointer' : 'cursor-default',
              isSelected ? 'bg-muted text-foreground' : 'text-foreground hover:bg-muted/60',
            )}
          >
            {isSelected ? <ActiveRail /> : null}
            <RowIcon icon={Icon} />
            <span className="min-w-0 flex-1 truncate">{config.label}</span>
            <Switch
              checked={isSelected}
              size="sm"
              tabIndex={-1}
              aria-hidden
              className="pointer-events-none"
            />
          </button>
        )
      })}
    </div>
  )
}

function ReasoningVariantsPanel({
  variants,
  currentVariantId,
  onSelect,
}: {
  variants: ReturnType<typeof getModelVariants>
  currentVariantId: string
  onSelect: (id: string) => void
}) {
  if (variants.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center px-3 py-6">
        <p className="text-xs text-muted-foreground">No reasoning levels for this model</p>
      </div>
    )
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto py-1">
      <ReasoningVariantsList variants={variants} currentVariantId={currentVariantId} onSelect={onSelect} />
    </div>
  )
}

/** Connected apps (MCP). The caller owns the panel header, so this is the body only. */
function ConnectionsPanel() {
  const { open: openAuthModal } = useAuthModal()
  const { user } = useUser()
  const servers = useMcpStore((s) => s.servers)
  const activeServers = useMcpStore((s) => s.activeServers)
  const toggleServer = useMcpStore((s) => s.toggleServer)

  if (user?.anon) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-6 text-center">
        <Lock className="size-4 text-muted-foreground" aria-hidden />
        <p className="text-[13px] text-muted-foreground">
          Connections need an account
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Sign in <ArrowRight className="size-3.5" aria-hidden />
        </button>
      </div>
    )
  }

  if (servers.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-6 text-center">
        <p className="text-[13px] text-muted-foreground">No connections yet</p>
        <button
          type="button"
          onClick={() => goTo('/apps')}
          className="cursor-pointer text-xs font-medium text-primary hover:underline"
        >
          Add a connection
        </button>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-0.5 p-1">
          {servers.map((server) => {
            const pending = server.authType === 'oauth' && server.oauthConnected !== true
            const active = !!activeServers[server.id]
            return (
              <div
                key={server.id}
                className={cn(ROW, active ? 'bg-muted' : 'hover:bg-muted/60')}
              >
                {active ? <ActiveRail /> : null}
                <span className="min-w-0 flex-1 truncate">{server.name}</span>
                {pending ? (
                  <span className="shrink-0 text-xs text-warning">Pending</span>
                ) : (
                  <Switch
                    checked={active}
                    size="sm"
                    onCheckedChange={() => toggleServer(server.id)}
                  />
                )}
              </div>
            )
          })}
        </div>
      </ScrollArea>
      <div className="shrink-0 border-t border-border p-1">
        <button
          type="button"
          onClick={() => goTo('/apps')}
          className={cn(ROW, 'cursor-pointer text-muted-foreground hover:bg-muted/60 hover:text-foreground')}
        >
          <RowIcon icon={Settings} />
          <span className="flex-1">Manage connections</span>
        </button>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------------- */

type Panel = 'sources' | 'connections' | 'reasoning' | 'modes' | null

export function ChatToolsPopover({
  fileInputRef,
  fileOnly = false,
  showPlus = true,
  showBadge = true,
}: ChatToolsPopoverProps) {
  const { user } = useUser()
  const sources = useSourceStore((s) => s.sources)
  const setSources = useSourceStore((s) => s.setSources)
  const view = useChatStore((s) => s.view)
  const currentMetadata = useChatStore((s) => s.currentMetadata)
  const selectedModelSlug = useChatStore((s) => s.selectedModelSlug)
  const selectedReasoning = useChatStore((s) => s.selectedReasoning)
  const setSelectedReasoning = useChatStore((s) => s.setSelectedReasoning)
  const selectedModeId = useChatStore((s) => s.selectedModeId)
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)
  const { enabled: enabledAgents } = useAgents()
  // Same roster as the standalone ModePicker — Siora always first, then the
  // user's enabled agents. Two lists that disagree is a bug waiting to happen.
  const roster = ['siora', ...enabledAgents.filter((id) => id !== 'siora')]
    .map((id) => getModeConfig(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
  const selectedMode = getModeConfig(selectedModeId) ?? roster[0]

  const model =
    getModelBySlug(selectedModelSlug) ?? getModelBySlug(DEFAULT_MODEL_SLUG) ?? publicModels[0]
  const reasoningVariants = model ? getModelVariants(model) : []
  const currentVariant =
    reasoningVariants.find((v) => v.id === selectedReasoning) ?? reasoningVariants[0]

  const [toolsOpen, setToolsOpen] = useState(false)
  // Start on the root menu. It used to start on 'sources', so opening the `+`
  // menu jumped straight past Sources/Connections/Mode/Reasoning into the
  // sources list — the menu was unreachable on desktop.
  const [panel, setPanel] = useState<Panel>(null)
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768)
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  // Refresh connections whenever the menu opens, so OAuth status
  // (oauthConnected) is fresh — otherwise a just-finished OAuth shows stale Pending.
  const mcpRefresh = useMcpStore((s) => s.refresh)
  const mcpFlush = useMcpStore((s) => s.flush)
  useEffect(() => {
    if (toolsOpen && user && !user.anon) void mcpRefresh()
  }, [toolsOpen, user, mcpRefresh])

  // Sandbox has its own row in the menu root, so it is not part of `allSources`.
  //
  // On a thread page the value is the thread's, not the composer's: sources are
  // frozen on `threads.metadata` at creation, and the store holds the *new-chat*
  // selection. Showing the store here would claim a thread had sandbox when it
  // did not (or vice versa), and toggling it would change nothing — admission
  // reads the frozen set. So a thread shows its frozen value, read-only, and the
  // control explains why.
  const isThreadView = view === 'chat'
  const frozenSources: Source[] | null = Array.isArray(
    (currentMetadata as { sources?: unknown } | null)?.sources,
  )
    ? ((currentMetadata as { sources: Source[] }).sources)
    : null
  // A thread shows what it started with; only a new chat shows the live toggle.
  const effectiveSources: Source[] = isThreadView && frozenSources ? frozenSources : sources
  const sandboxOn = effectiveSources.includes('sandbox')
  // Sandbox is fixed once the thread exists, and a guest can never run it at all.
  const sandboxLocked = Boolean(user?.anon) || isThreadView
  const activeConnectionCount = useMcpStore(
    (s) => s.servers.filter((server) => s.activeServers[server.id]).length,
  )

  if (fileOnly) {
    if (!showPlus) return null
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label="Upload files and images"
              className="tap-44 flex size-7 cursor-pointer items-center justify-center rounded-lg bg-muted/50 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          }
        >
          <Plus className="size-4 text-muted-foreground" />
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          Upload files and images
        </TooltipContent>
      </Tooltip>
    )
  }

  /* The menu body. Identical on both breakpoints — only the container differs. */
  const menu = (
    <>
      {panel === null ? (
        <>
          <button
            type="button"
            onClick={() => {
              fileInputRef.current?.click()
              setToolsOpen(false)
            }}
            className={cn(ROW, 'cursor-pointer text-foreground hover:bg-muted/60')}
          >
            <RowIcon icon={ImageIcon} />
            <span className="flex-1 font-medium">Upload files and images</span>
            <Kbd className="ml-1">Ctrl U</Kbd>
          </button>

          <div className="my-1 border-t border-border" />

          <NavRow
            icon={Globe}
            label="Sources"
            value={(() => {
              // A thread shows what it was started with; only a new chat shows
              // the composer's current selection.
              const data = effectiveSources.filter((s) => s !== 'sandbox')
              if (data.length === 0) return 'Off'
              if (data.length > 1) return `${data.length} on`
              return sourceConfig[data[0]].label
            })()}
            onClick={() => setPanel('sources')}
          />
          {/*
            Sandbox is compute, not a source — it runs code and produces files
            rather than reaching out for information — so it gets a direct
            toggle here instead of a row in the Sources list. It is a default-on
            control: a user should not have to discover it before asking for a
            chart or a PDF.
          */}
          <button
            type="button"
            role="checkbox"
            aria-checked={sandboxOn}
            disabled={sandboxLocked}
            onClick={() => {
              if (sandboxLocked) return
              setSources(
                sandboxOn ? sources.filter((s) => s !== 'sandbox') : [...sources, 'sandbox'],
              )
            }}
            title={
              user?.anon
                ? 'Sign in to run code'
                : isThreadView
                  ? 'Fixed for this chat — it was chosen when the chat started. Start a new chat to change it.'
                  : 'Run code and produce downloadable files in this chat'
            }
            className={cn(
              ROW,
              sandboxLocked ? 'cursor-default' : 'cursor-pointer',
              sandboxLocked
                ? 'text-muted-foreground'
                : 'text-foreground hover:bg-muted/60',
              sandboxOn ? 'bg-muted' : '',
            )}
          >
            {sandboxOn ? <ActiveRail /> : null}
            <RowIcon icon={TerminalSquare} />
            <span className="min-w-0 flex-1 truncate font-medium">Sandbox</span>
            {sandboxLocked ? (
              <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <Switch checked={sandboxOn} size="sm" tabIndex={-1} aria-hidden className="pointer-events-none" />
            )}
          </button>
          <NavRow icon={LayoutGrid} label="Connections" onClick={() => setPanel('connections')} />
          <NavRow
            icon={Layers}
            label="Mode"
            value={selectedMode?.name}
            onClick={() => setPanel('modes')}
          />
          {reasoningVariants.length > 0 ? (
            <NavRow
              icon={Brain}
              label="Reasoning"
              value={currentVariant?.label ?? 'Default'}
              onClick={() => setPanel('reasoning')}
            />
          ) : null}
        </>
      ) : panel === 'sources' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <PanelHeader title="Sources" onBack={() => setPanel(null)} />
          <div className="min-h-0 flex-1 overflow-y-auto p-1">
            <SourceCheckboxList
              sources={effectiveSources}
              onChange={setSources}
              isAnon={user?.anon}
              readOnly={isThreadView}
            />
          </div>
        </div>
      ) : panel === 'connections' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <PanelHeader
            title="Connections"
            count={activeConnectionCount}
            onBack={() => setPanel(null)}
          />
          <ConnectionsPanel />
        </div>
      ) : panel === 'modes' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <PanelHeader title="Mode" onBack={() => setPanel(null)} />
          <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1">
            {roster.map((mode) => {
              const active = mode.id === selectedModeId
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    setSelectedMode(mode.id)
                    setToolsOpen(false)
                  }}
                  className={cn(
                    ROW,
                    'items-start py-2 cursor-pointer',
                    active ? 'bg-muted text-foreground' : 'text-foreground hover:bg-muted/60',
                  )}
                >
                  {active ? <ActiveRail /> : null}
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center text-muted-foreground">
                    <mode.icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{mode.name}</span>
                    <span className="block text-xs leading-snug text-muted-foreground">
                      {mode.tagline}
                    </span>
                  </span>
                  {active ? (
                    <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <PanelHeader title="Reasoning" onBack={() => setPanel(null)} />
          <ReasoningVariantsPanel
            variants={reasoningVariants}
            currentVariantId={currentVariant?.id ?? ''}
            onSelect={setSelectedReasoning}
          />
        </div>
      )}
    </>
  )

  // The badge reports data sources only — sandbox is a control, not a source, so
  // counting it here made the pill read "2" for one real source.
  const badgeSources = effectiveSources.filter((s) => s !== 'sandbox')
  const sourceLabel = user?.anon
    ? 'Sources — sign in for more'
    : badgeSources.length === 0
      ? 'No sources'
      : badgeSources.map((s) => sourceConfig[s].label).join(', ')

  return (
    <Popover
      open={toolsOpen}
      onOpenChange={(v) => {
        setToolsOpen(v)
        if (!v) {
          setPanel(null)
          // Persist any local-only toggles as one batch when the menu closes.
          void mcpFlush()
        }
      }}
    >
      <div className="flex select-none items-center gap-2">
        {showPlus && (
          <Tooltip>
            <PopoverTrigger
              render={
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      data-onboarding-tools
                      aria-label="Tools and sources"
                      onClick={() => setPanel(null)}
                      className="tap-44 flex size-7 cursor-pointer items-center justify-center rounded-lg bg-muted/50 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  }
                >
                  <Plus className="size-4 text-muted-foreground" />
                </TooltipTrigger>
              }
            />
            <TooltipContent side="top" sideOffset={6}>
              Tools and sources
            </TooltipContent>
          </Tooltip>
        )}

        {showBadge && (
          <Tooltip>
            <PopoverTrigger
              render={
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={() => setPanel('sources')}
                      className="mr-2 flex h-7 min-w-7 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border border-border bg-muted px-1.5 transition-colors hover:bg-muted/70"
                    />
                  }
                >
                  {badgeSources.length === 0 ? (
                    <Layers className="size-3.5 text-muted-foreground" />
                  ) : (
                    <>
                      {(() => {
                        const Shown = sourceIcons[badgeSources[0]]
                        return <Shown className="size-3.5 text-muted-foreground" />
                      })()}
                      {badgeSources.length > 1 ? (
                        <span className="text-xs tabular-nums text-foreground">
                          +{badgeSources.length - 1}
                        </span>
                      ) : null}
                    </>
                  )}
                </TooltipTrigger>
              }
            />
            <TooltipContent side="top" sideOffset={6}>
              {sourceLabel}
            </TooltipContent>
          </Tooltip>
        )}
      </div>

      <PopoverContent
        className={cn(
          'w-64 rounded-lg border border-border bg-popover p-1 text-popover-foreground',
          isMobile
            ? 'flex max-h-[70dvh] min-h-[180px] flex-col overflow-hidden'
            : 'flex max-h-[min(70dvh,420px)] flex-col overflow-hidden',
        )}
        align="start"
        side="top"
        sideOffset={8}
      >
        {menu}
      </PopoverContent>
    </Popover>
  )
}

/** Standalone sources list + "coming soon" section — embedded in the mobile
 *  picker sheet's Sources tab (and reusable elsewhere). */
export function SourcesPanel({
  sources,
  onChange,
  isAnon = false,
}: {
  sources: Source[]
  onChange: (sources: Source[]) => void
  isAnon?: boolean
}) {
  return (
    <div className="flex-1 overflow-y-auto min-h-0">
      <SourceCheckboxList sources={sources} onChange={onChange} isAnon={isAnon} />
      <div className="mt-2 border-t border-border pt-2">
        <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">Coming soon</p>
        {comingSoonList.map((s) => (
          <div
            key={s.id}
            className="flex w-full select-none items-center gap-2 rounded-md px-2 py-2 text-muted-foreground opacity-50"
          >
            <span className="flex size-5 shrink-0 items-center justify-center">
              <s.icon className="size-4" />
            </span>
            <span className="flex-1 truncate text-[13px]">{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
