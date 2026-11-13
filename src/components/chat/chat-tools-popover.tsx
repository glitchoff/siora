"use client"

/**
 * The composer's `+` menu: what the model may reach (connections) and how it
 * thinks (mode, reasoning). Desktop opens it as a popover beside the composer;
 * mobile opens it as a small sheet above it. Both render the same `Menu` so the
 * two cannot drift apart.
 *
 * There is no source control. A chat runs one fixed tool budget, so there was
 * nothing for a toggle to change — see `#/lib/tools/group-config`.
 *
 * Active state is one mark everywhere — a hairline on the row's left edge and
 * one surface step. Nothing else is coloured, so the accent stays a reading
 * rather than decoration.
 */
import React, { useState, useEffect } from 'react'
import { useChatStore } from '#/lib/stores/chat'
import { getModelBySlug, getModelVariants, publicModels, DEFAULT_MODEL_SLUG } from '#/lib/ai/model'
import { useUser, useAgents } from '#/lib/use-user'
import { getModeConfig } from '#/lib/modes/catalog'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { cn } from '#/lib/utils'
import {
  Plus,
  ImageIcon,
  Settings,
  ChevronRight,
  Check,
  ArrowLeft,
  ArrowRight,
  Lock,
  Layers,
  Brain,
  LayoutGrid,
} from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '#/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import { Switch } from '#/components/ui/switch'
import { ScrollArea } from '#/components/ui/scroll-area'
import { useMcpStore } from '#/lib/mcp/store'
import { ReasoningVariantsList } from '#/components/chat/reasoning-variants-list'
import { Kbd } from '#/components/ui/kbd'
import { goTo } from '#/lib/router'

interface ChatToolsPopoverProps {
  fileInputRef: React.RefObject<HTMLInputElement | null>
  fileOnly?: boolean
  /** Show the + trigger button (left side). */
  showPlus?: boolean
  /** Show the right-side trigger button (mobile models/settings entry). */
  showBadge?: boolean
}

/* -------------------------------------------------------------------------
 * Row primitives. One height, one padding, one icon column, one radius, so a
 * menu row and a mode row read as the same list.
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

type Panel = 'connections' | 'reasoning' | 'modes' | null

export function ChatToolsPopover({
  fileInputRef,
  fileOnly = false,
  showPlus = true,
  showBadge = true,
}: ChatToolsPopoverProps) {
  const { user } = useUser()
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
            icon={LayoutGrid}
            label="Connections"
            value={activeConnectionCount > 0 ? String(activeConnectionCount) : undefined}
            onClick={() => setPanel('connections')}
          />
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
                      aria-label="Tools and settings"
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
              Tools and settings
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
                      aria-label="Tools and settings"
                      onClick={() => setPanel(null)}
                      className="mr-2 flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-muted transition-colors hover:bg-muted/70"
                    />
                  }
                >
                  <Layers className="size-3.5 text-muted-foreground" />
                </TooltipTrigger>
              }
            />
            <TooltipContent side="top" sideOffset={6}>
              Tools and settings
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
