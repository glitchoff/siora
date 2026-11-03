"use client"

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
  Flame,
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

const allSources: Source[] = [
  'web',
  'academic',
  'code',
  'entertainment',
  'sports',
  'sandbox',
  'crypto',
]

function SourceCheckboxList({
  sources,
  onChange,
  isAnon = false,
}: {
  sources: Source[]
  onChange: (sources: Source[]) => void
  className?: string
  isAnon?: boolean
}) {
  const { open: openAuthModal } = useAuthModal()

  return (
    <div className="space-y-0.5">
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
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm opacity-50 transition-colors cursor-pointer group hover:opacity-80"
            >
              <span className="flex size-5 shrink-0 items-center justify-center">
                <Icon className="size-4 text-muted-foreground" />
              </span>
              <span className="text-[13px] font-medium leading-none flex-1 text-muted-foreground">
                {config.label}
              </span>
              <Lock className="size-3 text-muted-foreground/50" />
            </button>
          )
        }

        const isSelected = sources.includes(source)
        const canToggle = !isAnon
        return (
          <button
            key={source}
            type="button"
            disabled={!canToggle}
            onClick={() => canToggle && onChange(isSelected ? sources.filter((s) => s !== source) : [...sources, source])}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors cursor-pointer group',
              !canToggle && 'cursor-default',
              isSelected
                ? 'bg-primary/10 text-primary font-medium'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/50',
            )}
          >
            <span className="flex size-5 shrink-0 items-center justify-center">
              <Icon className="size-4 text-current" />
            </span>
            <span className="text-[13px] font-medium leading-none flex-1">{config.label}</span>
            <div
              className={cn(
                'flex size-4 items-center justify-center rounded border border-muted-foreground/30 transition-colors',
                isSelected
                  ? 'bg-primary border-primary text-primary-foreground'
                  : 'group-hover:border-muted-foreground/50 bg-transparent',
              )}
            >
              {isSelected && <Check className="size-3 text-current stroke-[3.5px]" />}
            </div>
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
      <div className="flex flex-col items-center justify-center py-6 px-3 text-center gap-1 flex-1">
        <p className="text-xs text-muted-foreground">No reasoning levels for this model.</p>
      </div>
    )
  }
  return (
    <div className="py-1 flex-1 overflow-y-auto min-h-0">
      <ReasoningVariantsList variants={variants} currentVariantId={currentVariantId} onSelect={onSelect} />
    </div>
  )
}

/** Connections (MCP) panel — stubbed; MCP is not ported yet. */
function ConnectionsPanel() {
  const { open: openAuthModal } = useAuthModal()
  const { user } = useUser()
  const servers = useMcpStore(s => s.servers)
  const activeServers = useMcpStore(s => s.activeServers)
  const toggleServer = useMcpStore(s => s.toggleServer)

  const enabledCount = servers.filter(s => activeServers[s.id]).length

  return (
    <div className="flex flex-col h-full min-h-[150px]">
      <div className="flex items-center justify-between px-2.5 pt-1.5 pb-1 border-b border-border/40 mb-1">
        <span className="text-xs font-medium text-muted-foreground">
          Connections
        </span>
        {enabledCount > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">
            {enabledCount}
          </span>
        )}
      </div>

      {user?.anon ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center select-none">
          <div className="flex size-10 items-center justify-center rounded-xl border border-border/30 bg-muted/40">
            <Lock className="size-4 text-muted-foreground/60" />
          </div>
          <p className="text-sm font-semibold text-foreground">Sign in to connect sources</p>
          <button
            type="button"
            onClick={openAuthModal}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 cursor-pointer"
          >
            Sign in <ArrowRight className="size-3" />
          </button>
        </div>
      ) : servers.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-6 px-3 text-center gap-2 flex-1">
          <p className="text-xs text-muted-foreground">No apps connected yet.</p>
          <button
            onClick={() => goTo('/apps')}
            className="text-xs font-semibold text-primary hover:underline cursor-pointer"
          >
            Add connections
          </button>
        </div>
      ) : (
        <ScrollArea className="max-h-[180px] pr-2 flex-1">
          <div className="space-y-0.5">
            {servers.map(server => {
              const pending = server.authType === 'oauth' && server.oauthConnected !== true
              const active = !!activeServers[server.id]
              return (
                <div
                  key={server.id}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-muted/40"
                >
                  <span className="truncate max-w-[150px] text-xs font-medium">
                    {server.name}
                  </span>
                  {pending ? (
                    <span className="shrink-0 text-xs text-warning">
                      Pending
                    </span>
                  ) : (
                    <Switch
                      checked={active}
                      onCheckedChange={() => toggleServer(server.id)}
                      className="scale-90"
                    />
                  )}
                </div>
              )
            })}
          </div>
        </ScrollArea>
      )}

      {!user?.anon && servers.length > 0 && (
        <div className="border-t border-border/40 mt-auto pt-2">
          <button
            onClick={() => goTo('/apps')}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer font-medium"
          >
            <Settings className="size-3.5" /> Manage connections
          </button>
        </div>
      )}
    </div>
  )
}

export function ChatToolsPopover({
  fileInputRef,
  fileOnly = false,
  showPlus = true,
  showBadge = true,
}: ChatToolsPopoverProps) {
  const { user } = useUser()
  const sources = useSourceStore((s) => s.sources)
  const setSources = useSourceStore((s) => s.setSources)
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
  const currentVariant = reasoningVariants.find((v) => v.id === selectedReasoning) ?? reasoningVariants[0]

  const [toolsOpen, setToolsOpen] = useState(false)
  const [activePanel, setActivePanel] = useState<'sources' | 'apps' | 'variants' | 'modes' | null>('sources')
  const [isMobile, setIsMobile] = useState(false)

useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768)
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  // Refresh the connections list whenever the popover is opened, so OAuth status
  // (oauthConnected) is fresh — otherwise a just-finished OAuth shows stale Pending.
  const mcpRefresh = useMcpStore(s => s.refresh)
  const mcpFlush = useMcpStore(s => s.flush)
  const { user: mcpUser } = useUser()
  useEffect(() => {
    if (toolsOpen && mcpUser && !mcpUser.anon) void mcpRefresh()
  }, [toolsOpen, mcpUser, mcpRefresh])

  const shownSource = allSources.find((s) => sources.includes(s)) ?? sources[0]

  if (fileOnly) {
    if (!showPlus) return null
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label="Upload files and images"
              className="tap-44 flex size-7 items-center justify-center rounded-lg border-none bg-muted/50 transition-colors hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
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

  return (
    <Popover
      open={toolsOpen}
      onOpenChange={(v) => {
        setToolsOpen(v)
        if (!v) {
          setActivePanel(null)
          // Persist any local-only toggles as one batch when the popover closes.
          void mcpFlush()
        }
      }}
    >
      <div className="flex items-center gap-2 select-none">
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
                      onClick={() => setActivePanel(isMobile ? null : 'sources')}
                      className="tap-44 flex size-7 items-center justify-center rounded-lg border-none bg-muted/50 transition-colors hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
                    />
                  }
                >
                  <Plus className="size-4 text-muted-foreground" />
                </TooltipTrigger>
              }
            />
            <TooltipContent side="top" sideOffset={6}>
              Tools & sources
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
                      onClick={() => setActivePanel('sources')}
                      className="flex h-7 min-w-7 mr-2 shrink-0 cursor-pointer select-none items-center justify-center gap-1 overflow-hidden rounded-lg border border-border/60 bg-muted/70 px-1.5 shadow-sm backdrop-blur transition-colors duration-200 hover:bg-muted active:scale-95"
                    />
                  }
                >
                  {sources.length === 0 ? (
                    <Layers className="size-3.5 text-muted-foreground" />
                  ) : (
                    <>
                      {(() => {
                        const Shown = sourceIcons[shownSource]
                        return <Shown className="size-3.5 text-muted-foreground" />
                      })()}
                      {sources.length > 1 && (
                        <span className="text-xs font-medium tabular-nums text-foreground">
                          +{sources.length - 1}
                        </span>
                      )}
                    </>
                  )}
                </TooltipTrigger>
              }
            />
            <TooltipContent side="top" sideOffset={6}>
              {user?.anon
                ? 'Sources — sign in to unlock more'
                : sources.length === 0
                  ? 'Chat mode — no external sources'
                  : sources.map((s) => sourceConfig[s].label).join(', ')}
            </TooltipContent>
          </Tooltip>
        )}
      </div>

      <PopoverContent
        className={cn(
          isMobile
            ? 'w-64 p-1.5 shadow-xl relative rounded-lg bg-popover text-popover-foreground border border-border/40'
            : 'flex flex-row gap-2 p-0 bg-transparent border-none shadow-none ring-0 w-auto outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 data-[side=top]:items-end data-[side=bottom]:items-start',
        )}
        align="start"
        side="top"
        sideOffset={8}
      >
        {isMobile ? (
          <div className="w-full flex flex-col gap-0.5 min-h-[150px] max-h-[360px] overflow-hidden">
            {activePanel === null ? (
              <>
                <p className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
                  Capture
                </p>
                <button
                  onClick={() => {
                    fileInputRef.current?.click()
                    setToolsOpen(false)
                  }}
                  className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-foreground transition-colors hover:bg-muted cursor-pointer"
                >
                  <span className="flex size-5 shrink-0 items-center justify-center text-foreground">
                    <ImageIcon className="size-4" />
                  </span>
                  <span className="font-medium text-[13px]">Upload files and images</span>
                  <Kbd className="ml-auto">Ctrl U</Kbd>
                </button>
                <div className="my-1 border-t border-border/40" />
                <button
                  onClick={() => setActivePanel('apps')}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-foreground transition-colors hover:bg-muted cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
                      <LayoutGrid className="size-4" />
                    </span>
                    <span className="text-sm font-medium text-[13px]">Connections</span>
                  </div>
                  <ChevronRight className="ml-auto size-3.5 text-muted-foreground/70" />
                </button>
                <button
                  onClick={() => setActivePanel('sources')}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-foreground transition-colors hover:bg-muted cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
                      <Globe className="size-4" />
                    </span>
                    <span className="text-sm font-medium text-[13px]">Sources</span>
                  </div>
                  <ChevronRight className="ml-auto size-3.5 text-muted-foreground/70" />
                </button>
                <button
                  onClick={() => setActivePanel('modes')}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-foreground transition-colors hover:bg-muted cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
                      <Layers className="size-4" />
                    </span>
                    <span className="text-sm font-medium text-[13px]">Mode</span>
                  </div>
                  <span className="ml-auto flex shrink-0 items-center gap-1.5">
                    <span className="truncate text-xs text-muted-foreground">
                      {selectedMode?.name}
                    </span>
                    <ChevronRight className="size-3.5 text-muted-foreground/70" />
                  </span>
                </button>
                {reasoningVariants.length > 0 && (
                  <button
                    onClick={() => setActivePanel('variants')}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-foreground transition-colors hover:bg-muted cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
                        <Flame className="size-4" />
                      </span>
                      <span className="text-sm font-medium text-[13px]">Reasoning</span>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {currentVariant?.label ?? 'Default'}
                    </span>
                  </button>
                )}
              </>
            ) : activePanel === 'sources' ? (
              <div className="flex flex-col flex-1 min-h-0">
                <div className="mb-1 flex items-center gap-2 border-b border-border/40 px-2 py-1.5 shrink-0">
                  <button
                    onClick={() => setActivePanel(null)}
                    className="p-0.5 -ml-1 rounded hover:bg-muted transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="size-4 text-muted-foreground" />
                  </button>
                  <span className="text-xs font-medium text-muted-foreground">
                    Sources
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto min-h-0">
                  <SourceCheckboxList sources={sources} onChange={setSources} isAnon={user?.anon} />
                </div>
              </div>
            ) : activePanel === 'modes' ? (
              <div className="flex flex-col flex-1 min-h-0">
                <div className="flex items-center gap-2 border-b border-border/40 px-2 py-1.5 shrink-0">
                  <button
                    onClick={() => setActivePanel(null)}
                    className="p-0.5 -ml-1 rounded hover:bg-muted transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="size-4 text-muted-foreground" />
                  </button>
                  <span className="text-xs font-medium text-muted-foreground">Mode</span>
                </div>
                <div className="flex-1 overflow-y-auto min-h-0 py-1">
                  {roster.map((mode) => (
                    <button
                      key={mode.id}
                      onClick={() => {
                        setSelectedMode(mode.id)
                        setToolsOpen(false)
                      }}
                      className={cn(
                        'flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors cursor-pointer',
                        mode.id === selectedModeId ? 'bg-[var(--lagoon)]/10' : 'hover:bg-muted',
                      )}
                    >
                      <span
                        aria-hidden
                        className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-gradient-to-br ${mode.gradient} text-foreground`}
                      >
                        <mode.icon className="size-3" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-foreground">
                          {mode.name}
                        </span>
                        <span className="block text-xs leading-snug text-muted-foreground">
                          {mode.tagline}
                        </span>
                      </span>
                      {mode.id === selectedModeId ? (
                        <Check className="mt-0.5 size-3.5 shrink-0 text-[var(--lagoon)]" />
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            ) : activePanel === 'variants' ? (
              <div className="flex flex-col flex-1 min-h-0">
                <div className="flex items-center gap-2 border-b border-border/40 px-2 py-1.5 shrink-0">
                  <button
                    onClick={() => setActivePanel(null)}
                    className="p-0.5 -ml-1 rounded hover:bg-muted transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="size-4 text-muted-foreground" />
                  </button>
                  <span className="text-xs font-medium text-muted-foreground">
                    Reasoning effort
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto min-h-0">
                  <ReasoningVariantsPanel
                    variants={reasoningVariants}
                    currentVariantId={currentVariant?.id ?? ''}
                    onSelect={setSelectedReasoning}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col flex-1 min-h-0">
                <div className="mb-1 flex items-center gap-2 border-b border-border/40 px-2 py-1.5 shrink-0">
                  <button
                    onClick={() => setActivePanel(null)}
                    className="p-0.5 -ml-1 rounded hover:bg-muted transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="size-4 text-muted-foreground" />
                  </button>
                  <span className="text-xs font-medium text-muted-foreground">
                    Connections
                  </span>
                </div>
                <ConnectionsPanel />
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="w-64 flex flex-col gap-0.5 rounded-lg bg-popover text-popover-foreground border border-border/40 p-1.5 shadow-xl backdrop-blur-md h-fit">
              <p className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
                Capture
              </p>
              <button
                onClick={() => {
                  fileInputRef.current?.click()
                  setToolsOpen(false)
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-foreground transition-colors hover:bg-muted cursor-pointer"
              >
                <span className="flex size-5 shrink-0 items-center justify-center text-foreground">
                  <ImageIcon className="size-4" />
                </span>
                <span className="font-medium text-[13px]">Upload files and images</span>
                <Kbd className="ml-auto">Ctrl U</Kbd>
              </button>
              <div className="my-1 border-t border-border/40" />
              <button
                onClick={() => setActivePanel('apps')}
                className={cn(
                  'flex w-full items-center justify-between rounded-md px-2.5 py-2 text-foreground transition-colors cursor-pointer',
                  activePanel === 'apps' ? 'bg-muted' : 'hover:bg-muted',
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
                    <LayoutGrid className="size-4" />
                  </span>
                  <span className="text-sm font-medium text-[13px]">Connections</span>
                </div>
                <ChevronRight className="ml-auto size-3.5 text-muted-foreground/70" />
              </button>
              <button
                onClick={() => setActivePanel('sources')}
                className={cn(
                  'flex w-full items-center justify-between rounded-md px-2.5 py-2 text-foreground transition-colors cursor-pointer',
                  activePanel === 'sources' ? 'bg-muted' : 'hover:bg-muted',
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
                    <Globe className="size-4" />
                  </span>
                  <span className="text-sm font-medium text-[13px]">Sources</span>
                </div>
                <ChevronRight className="ml-auto size-3.5 text-muted-foreground/70" />
              </button>
              {reasoningVariants.length > 0 && (
                <button
                  onClick={() => setActivePanel('variants')}
                  className={cn(
                    'flex w-full items-center justify-between rounded-md px-2.5 py-2 text-foreground transition-colors cursor-pointer',
                    activePanel === 'variants' ? 'bg-muted' : 'hover:bg-muted',
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
                      <Flame className="size-4" />
                    </span>
                    <span className="text-sm font-medium text-[13px]">Reasoning</span>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {currentVariant?.label ?? 'Default'}
                  </span>
                </button>
              )}
            </div>

            {activePanel === 'sources' && (
              <div className="w-64 flex flex-col rounded-lg bg-popover text-popover-foreground border border-border/40 p-1.5 shadow-xl backdrop-blur-md h-[280px]">
                <p className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted-foreground border-b border-border/40 mb-1 shrink-0">
                  Sources
                </p>
                <div className="flex-1 overflow-y-auto min-h-0">
                  <SourceCheckboxList sources={sources} onChange={setSources} isAnon={user?.anon} />
                  <div className="border-t border-border/40 mt-2 pt-2">
                    <p className="px-2.5 pb-1 text-xs text-muted-foreground">
                      Coming soon
                    </p>
                    {comingSoonList.map((s) => (
                      <div
                        key={s.id}
                        className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 opacity-40 select-none"
                      >
                        <span className="flex size-5 shrink-0 items-center justify-center">
                          <s.icon className="size-4 text-muted-foreground" />
                        </span>
                        <span className="text-[13px] font-medium leading-none flex-1 text-muted-foreground">
                          {s.label}
                        </span>
                        <span className="text-[9px] text-muted-foreground/40 bg-muted/50 px-1.5 py-0.5 rounded font-medium select-none">
                          Soon
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activePanel === 'apps' && (
              <div className="w-64 flex flex-col rounded-lg bg-popover text-popover-foreground border border-border/40 p-1.5 shadow-xl backdrop-blur-md h-[280px]">
                <ConnectionsPanel />
              </div>
            )}

            {activePanel === 'variants' && (
              <div className="w-64 flex flex-col rounded-lg bg-popover text-popover-foreground border border-border/40 p-1.5 shadow-xl backdrop-blur-md h-[280px]">
                <p className="px-2.5 pt-1.5 pb-0.5 text-xs font-medium text-muted-foreground border-b border-border/40 shrink-0">
                  Reasoning effort
                </p>
                <ReasoningVariantsPanel
                  variants={reasoningVariants}
                  currentVariantId={currentVariant?.id ?? ''}
                  onSelect={setSelectedReasoning}
                />
              </div>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
/** Standalone sources list + "coming soon" section � embedded in the mobile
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
      <div className="border-t border-border/40 mt-2 pt-2">
        <p className="px-2.5 pb-1 text-xs text-muted-foreground">
          Coming soon
        </p>
        {comingSoonList.map((s) => (
          <div
            key={s.id}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 opacity-40 select-none"
          >
            <span className="flex size-5 shrink-0 items-center justify-center">
              <s.icon className="size-4 text-muted-foreground" />
            </span>
            <span className="text-[13px] font-medium leading-none flex-1 text-muted-foreground">
              {s.label}
            </span>
            <span className="text-[9px] text-muted-foreground/40 bg-muted/50 px-1.5 py-0.5 rounded font-medium select-none">
              Soon
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
