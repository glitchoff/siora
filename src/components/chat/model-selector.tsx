/**
 * Full model selector — ported from siora-chat `components/chat/model-selector.tsx`.
 *
 * Adapted: `next/navigation` → `lib/router` (`goTo`), `@/` → `#/`,
 * `next-themes`-independent, no `brand/warning/success` tokens (siora-ai uses
 * primary/foreground/muted), and no billing (feature limits are a no-op stub).
 */
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import {
  Check,
  ChevronDown,
  Lock,
  Crown,
  Brain,
  Eye,
  Wrench,
  Search,
  Cpu,
  Star,
  Layers,
  FileText,
  Flame,
  TriangleAlert,
  KeyRound,
} from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '#/components/ui/popover'
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '#/components/ui/drawer'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import {
  publicModels,
  freeModels,
  getPublicModelBySlug,
  getModelCategory,
  ANON_ALLOWED_MODELS,
  MODEL_SORT_ORDER,
  DEFAULT_MODEL_SLUG,
  type SioraModel,
} from '#/lib/ai/model'
import { useBilling, useFeatureLimits, useUser } from '#/lib/use-user'
import { canAccess } from '#/lib/ai/pricing'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { useByokModels } from '#/lib/use-byok-models'
import { useIsMobile } from '#/hooks/use-mobile'
import { goTo } from '#/lib/router'
import { cn } from '#/lib/utils'
import { toast } from 'sonner'

const PROVIDER_NAMES: Record<string, string> = {
  all: 'All providers',
  openai: 'OpenAI',
  nvidia: 'NVIDIA',
  google: 'Google',
  mistral: 'Mistral',
  deepseek: 'DeepSeek',
  cloudflare: 'Cloudflare Workers AI',
  llama: 'Llama',
  zai: 'Zhipu AI',
  moonshotai: 'Moonshot',
  stealth: 'Stealth',
}

function ProviderLogo({ providerId, className }: { providerId: string; className?: string }) {
  const isMono = ['openai', 'moonshot', 'moonshotai', 'xai'].includes(providerId.toLowerCase())
  // models.dev ids do not always match our logo files.
  const logoId = providerId === 'cloudflare-workers-ai' ? 'cloudflare' : providerId
  return (
    <img
      src={`/logos/providers/${logoId}.svg`}
      alt={providerId}
      className={cn(
        'shrink-0 object-contain transition-transform duration-300 group-hover/item:scale-105',
        isMono && 'dark:invert',
        className,
      )}
      onError={(e) => {
        e.currentTarget.style.display = 'none'
      }}
    />
  )
}

function SignalStrength({ rating }: { rating: 'fast' | 'standard' | 'high' }) {
  // siora-chat used bg-success/bg-warning/bg-destructive; siora-ai has no
  // success/warning tokens, so map to the neutral palette.
  const activeColor =
    rating === 'fast'
      ? 'bg-primary'
      : rating === 'standard'
        ? 'bg-muted-foreground/50'
        : 'bg-destructive'
  return (
    <div
      className="inline-flex items-end gap-0.5 h-3 px-1 shrink-0"
      title={
        rating === 'fast'
          ? 'Fast response'
          : rating === 'standard'
            ? 'Balanced performance'
            : 'High reasoning capacity'
      }
    >
      <div className={cn('w-[2.5px] rounded-t-[1.3px]', activeColor, 'h-1.5')} />
      <div className={cn('w-[2.5px] rounded-t-[1.3px]', activeColor, 'h-2.5')} />
      <div className={cn('w-[2.5px] rounded-t-[1.3px]', rating === 'high' ? activeColor : 'bg-muted-foreground/30', 'h-3.5')} />
    </div>
  )
}

export function ModelSelector({
  value,
  onValueChange,
  embedded = false,
}: {
  value: string
  onValueChange: (slug: string) => void
  /** Render just the picker content (for embedding in a mobile sheet tab). */
  embedded?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTab, setActiveTab] = useState<'all' | 'fast' | 'thinking' | 'vision' | 'starred'>('all')
  const [selectedProvider, setSelectedProvider] = useState<string>('all')
  const [showProviders, setShowProviders] = useState(false)
  const [starredSlugs, setStarredSlugs] = useState<string[]>([])
  const [focusedIndex, setFocusedIndex] = useState<number>(-1)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const listContainerRef = useRef<HTMLDivElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)

  const { user } = useUser()
  const { open: openAuthModal } = useAuthModal()
  const isAnon = !!user?.anon
  const isMobile = useIsMobile()
  const featureLimits = useFeatureLimits()
  const billing = useBilling()
  const byokModels = useByokModels()

  // BYOK models lead: they are the user's own, already paid for, and the list
  // is short. Hosted models follow in catalog order.
  const allModels = useMemo(() => [...byokModels, ...publicModels], [byokModels])

  // Gate model access on the active subscription plan. Billing reports a plan
  // ("pro") plus a status; only an active subscription unlocks Pro-tier models.
  // There is no "max" plan or tier shipped yet, so free/pro covers the catalog.
  const userPlan: 'free' | 'pro' =
    billing?.plan && billing.plan.status === 'active' && billing.plan.plan === 'pro'
      ? 'pro'
      : 'free'

  const isModelLocked = (model: SioraModel) => {
    // A BYOK model is never locked — the user's own key pays for it.
    if (model.value.startsWith('byok:')) return false
    return isAnon
      ? !(ANON_ALLOWED_MODELS as readonly string[]).includes(model.value)
      : !canAccess(model.tier ?? 'free', userPlan)
  }

  const isModelExhausted = (model: SioraModel) => {
    if (isModelLocked(model)) return false
    const entry = featureLimits[`category:${getModelCategory(model.value)}`]
    return !!entry && entry.limit !== -1 && !entry.allowed
  }

  const selected =
    allModels.find(m => m.value === value) ??
    getPublicModelBySlug(DEFAULT_MODEL_SLUG) ??
    publicModels[0]!

  useEffect(() => {
    const saved = localStorage.getItem('siora-starred-models')
    if (saved) {
      try {
        setStarredSlugs(JSON.parse(saved))
      } catch (e) {
        console.error(e)
      }
    }
  }, [])

  const toggleStar = useCallback((slug: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setStarredSlugs((prev) => {
      const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
      localStorage.setItem('siora-starred-models', JSON.stringify(next))
      return next
    })
  }, [])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowProviders(false)
      }
    }
    if (showProviders) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showProviders])

  const activeProviders = useMemo(() => {
    const set = new Set<string>()
    for (const m of allModels) {
      if (m.providerId) set.add(m.providerId)
    }
    return Array.from(set)
  }, [allModels])

  const providerModelCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 }
    counts.all = allModels.length
    for (const m of allModels) {
      if (m.providerId) {
        counts[m.providerId] = (counts[m.providerId] || 0) + 1
      }
    }
    return counts
  }, [allModels])

  const displayModels = useMemo(() => {
    let list = allModels
    if (selectedProvider !== 'all') {
      list = list.filter((m) => m.providerId === selectedProvider)
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter(
        (m) =>
          m.label.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q) ||
          m.provider.toLowerCase().includes(q),
      )
    }
    if (activeTab === 'fast') {
      list = list.filter((m) => m.tier === 'free' || m.value.includes('flash') || m.value.includes('nano'))
    } else if (activeTab === 'thinking') {
      list = list.filter((m) => m.capabilities.reasoning)
    } else if (activeTab === 'vision') {
      list = list.filter((m) => m.capabilities.vision)
    } else if (activeTab === 'starred') {
      list = list.filter((m) => starredSlugs.includes(m.value))
    }
    const tierOrder: Record<string, number> = { free: 0, pro: 1, max: 2 }
    return list.slice().sort((a, b) => {
      // BYOK models always lead: they are the user's own, already paid for.
      const aByok = a.value.startsWith('byok:') ? 0 : 1
      const bByok = b.value.startsWith('byok:') ? 0 : 1
      if (aByok !== bByok) return aByok - bByok
      const tierDiff = (tierOrder[a.tier ?? 'free'] ?? 3) - (tierOrder[b.tier ?? 'free'] ?? 3)
      if (tierDiff !== 0) return tierDiff
      return (MODEL_SORT_ORDER[a.value] ?? Infinity) - (MODEL_SORT_ORDER[b.value] ?? Infinity)
    })
  }, [selectedProvider, searchQuery, activeTab, starredSlugs, allModels])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const count = displayModels.length
      if (count === 0) return
      switch (e.key) {
        case 'ArrowDown': {
          e.preventDefault()
          setFocusedIndex((prev) => (prev < count - 1 ? prev + 1 : 0))
          break
        }
        case 'ArrowUp': {
          e.preventDefault()
          setFocusedIndex((prev) => (prev > 0 ? prev - 1 : count - 1))
          break
        }
        case 'Enter': {
          e.preventDefault()
          if (focusedIndex >= 0 && focusedIndex < count) {
            const model = displayModels[focusedIndex]
            if (!isModelLocked(model) && !isModelExhausted(model)) {
              onValueChange(model.value)
              setOpen(false)
            }
          }
          break
        }
        case 'Escape': {
          setOpen(false)
          break
        }
      }
    },
    [displayModels, focusedIndex, userPlan, featureLimits, onValueChange],
  )

  useEffect(() => {
    if (focusedIndex < 0 || !listContainerRef.current) return
    const items = listContainerRef.current.children
    const item = items[focusedIndex] as HTMLElement
    if (item && typeof item.scrollIntoView === 'function') {
      item.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [focusedIndex])

  useEffect(() => {
    if (open) {
      const idx = displayModels.findIndex((m) => m.value === selected.value)
      setFocusedIndex(idx >= 0 ? idx : 0)
      if (!isMobile) {
        setTimeout(() => searchInputRef.current?.focus(), 80)
      }
    } else {
      setFocusedIndex(-1)
      setSearchQuery('')
      setActiveTab('all')
      setSelectedProvider('all')
      setShowProviders(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selected.value, isMobile])

  useEffect(() => {
    setFocusedIndex(displayModels.length > 0 ? 0 : -1)
  }, [searchQuery, selectedProvider, activeTab, displayModels.length])

  const handleUpgrade = (e: React.MouseEvent) => {
    e.stopPropagation()
    setOpen(false)
    goTo('/pricing')
  }

  const getProviderName = (id: string) => PROVIDER_NAMES[id] || id.charAt(0).toUpperCase() + id.slice(1)

  const renderContent = () => (
    <TooltipProvider delay={350}>
      <div className="flex flex-col flex-1 min-h-0 h-full w-full bg-popover text-popover-foreground relative select-none">
        <div className="px-3 pt-3 pb-1.5 shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground/50" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search models"
              aria-label="Search models"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-muted/40 border border-border/40 focus:outline-none focus:ring-1.5 focus:ring-ring/25 focus:border-primary/45 placeholder:text-muted-foreground/50 transition-colors duration-150"
            />
          </div>
        </div>

        <div className="px-3 pb-2 shrink-0 flex items-center justify-between border-b border-border/30 relative">
          <div className="flex items-center gap-0.5 overflow-x-auto overscroll-contain touch-pan-x no-scrollbar flex-1 mr-2">
            {([
              { key: 'all', label: 'All' },
              { key: 'fast', label: 'Fast' },
              { key: 'thinking', label: 'Thinking' },
              { key: 'vision', label: 'Vision' },
              { key: 'starred', label: 'Starred' },
            ] as const).map((tab) => {
              const active = activeTab === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    'px-2.5 py-1 text-xs rounded-lg font-medium transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-ring/45',
                    active
                      ? 'bg-muted text-foreground'
                      : 'text-muted-foreground hover:bg-muted/45 hover:text-foreground',
                  )}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowProviders(!showProviders)}
            className={cn(
              'p-1.5 rounded-lg text-muted-foreground/75 hover:bg-muted/75 hover:text-foreground transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-ring/45',
              showProviders && 'bg-muted text-foreground',
            )}
            title="Filter by Provider"
          >
            <Layers className="size-4" />
          </button>

          {showProviders && (
            <div
              ref={dropdownRef}
              className="absolute right-3 top-10 w-48 rounded-xl border border-border bg-popover shadow-md p-1 z-50 animate-in fade-in-50 slide-in-from-top-1 duration-150"
            >
              <button
                type="button"
                onClick={() => {
                  setSelectedProvider('all')
                  setShowProviders(false)
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg hover:bg-accent hover:text-accent-foreground text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Cpu className="size-3.5 text-muted-foreground/60" />
                  <span className="font-medium text-foreground">All providers</span>
                </div>
                {selectedProvider === 'all' && <Check className="size-3 text-primary stroke-[2.5]" />}
              </button>

              <div className="h-[1px] bg-border/40 my-1" />

              <div className="max-h-[160px] overflow-y-auto thin-scrollbar">
                {activeProviders.map((providerId) => {
                  const active = selectedProvider === providerId
                  const count = providerModelCounts[providerId] || 0
                  return (
                    <button
                      key={providerId}
                      type="button"
                      onClick={() => {
                        setSelectedProvider(providerId)
                        setShowProviders(false)
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg hover:bg-accent hover:text-accent-foreground text-left cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0 truncate">
                        <div className="flex size-4 items-center justify-center shrink-0">
                          <ProviderLogo providerId={providerId} className="size-3.5" />
                        </div>
                        <span className="truncate text-muted-foreground hover:text-foreground font-medium">
                          {getProviderName(providerId)}
                        </span>
                        <span className="text-[10px] text-muted-foreground/40 font-mono">({count})</span>
                      </div>
                      {active && <Check className="size-3 text-primary stroke-[2.5]" />}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <div
          ref={listContainerRef}
          className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-2 py-1 min-h-0 space-y-0.5 thin-scrollbar"
        >
          {userPlan === 'free' && activeTab === 'all' && searchQuery === '' && selectedProvider === 'all' && (
            <div className="m-1 p-3 flex items-center justify-between rounded-xl bg-muted/30 border border-border/40 hover:bg-muted/45 transition-colors duration-150">
              <div className="flex items-center gap-3">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 border border-primary/20 text-primary shadow-inner">
                  <Crown className="size-4 text-primary" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-foreground">
                    {isAnon ? 'Sign in to unlock all models' : 'Unlock more models'}
                  </div>
                  <div className="text-[10px] text-muted-foreground font-medium">
                    {isAnon ? `Free plan includes ${freeModels.map((m) => m.label).join(' + ')}` : 'Every model, one plan'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={isAnon ? openAuthModal : handleUpgrade}
                className="px-3.5 py-1 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground rounded-full shadow-sm hover:scale-102 active:scale-98 transition-colors cursor-pointer"
              >
                {isAnon ? 'Sign in' : 'Upgrade'}
              </button>
            </div>
          )}

          {displayModels.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2 text-center">
              <Search className="size-6 text-muted-foreground/20" />
              <span className="text-xs text-muted-foreground/50 font-medium">No models found</span>
            </div>
          ) : (
            displayModels.map((model, index) => {
              const isSelected = model.value === selected.value
              const locked = isModelLocked(model)
              const exhausted = isModelExhausted(model)
              const isFocused = focusedIndex === index
              const isStarred = starredSlugs.includes(model.value)

              const speedRating: 'fast' | 'standard' | 'high' =
                model.tier === 'free' || model.value.includes('flash') || model.value.includes('nano')
                  ? 'fast'
                  : model.tier === 'max' || model.capabilities.reasoning
                    ? 'high'
                    : 'standard'

              return (
                <div
                  key={model.value}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={locked || exhausted || undefined}
                  onClick={() => {
                    if (locked) {
                      if (isAnon) {
                        openAuthModal()
                      } else {
                        toast.info(`Upgrade to ${model.tier === 'max' ? 'Max' : 'Pro'} to use ${model.label}`)
                      }
                      return
                    }
                    if (exhausted) {
                      toast.warning(`${model.label} is out of daily usage — resets at midnight`)
                      return
                    }
                    onValueChange(model.value)
                    setOpen(false)
                  }}
                  onMouseEnter={() => setFocusedIndex(index)}
                  className={cn(
                    'group/item flex flex-col gap-0.5 rounded-xl px-3 py-2 transition-colors duration-150 select-none border outline-none focus-visible:ring-2 focus-visible:ring-ring/45',
                    locked
                      ? 'opacity-40 grayscale bg-muted/15 border-dashed border-border/30 cursor-not-allowed'
                      : exhausted
                        ? 'opacity-55 bg-muted/5 border-dashed border-border/25 cursor-not-allowed'
                        : isSelected
                          ? 'bg-accent/80 border-border/50 cursor-pointer'
                          : isFocused
                            ? 'bg-accent/40 border-accent-foreground/5 cursor-pointer'
                            : 'hover:bg-accent/25 border-transparent cursor-pointer',
                  )}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div
                        className={cn(
                          'flex size-7 shrink-0 items-center justify-center rounded-lg border shadow-sm',
                          locked ? 'border-border/20 bg-muted/20' : 'border-border/30 bg-muted/40',
                        )}
                      >
                        <ProviderLogo providerId={model.providerId} className={cn('size-4', locked && 'opacity-40')} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={cn(
                              'truncate text-[12.5px] font-semibold tracking-tight',
                              locked
                                ? 'text-muted-foreground/60'
                                : isSelected
                                  ? 'text-primary'
                                  : 'text-foreground',
                            )}
                          >
                            {model.label}
                          </span>

                          {!locked && <SignalStrength rating={speedRating} />}

                          {/* A BYOK model is the user's own: their key, their
                              provider, their bill. It must be distinguishable
                              from a hosted model at a glance. */}
                          {model.value.startsWith('byok:') && (
                            <span className="shrink-0 rounded px-1.5 py-0.5 text-[8.5px] font-semibold uppercase tracking-wide border leading-none inline-flex items-center gap-0.5 bg-[var(--lagoon)]/10 text-[var(--lagoon-deep)] border-[var(--lagoon)]/20">
                              <KeyRound className="size-2.5" />
                              Your key
                            </span>
                          )}

                          {model.wildcard && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <span className="shrink-0 rounded px-1.5 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wide border leading-none inline-flex items-center gap-0.5 bg-muted/40 text-muted-foreground border-border/20 cursor-help" />
                                }
                              >
                                <Flame className="size-2.5" />
                                Wild
                              </TooltipTrigger>
                              <TooltipContent side="top" sideOffset={5}>
                                Wildcard model, high demand. Throughput may vary and responses can be slower.
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                        <p className="mt-0.5 text-[10px] truncate leading-tight font-medium text-muted-foreground/60">
                          {locked ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-muted-foreground">
                              <Lock className="size-3" />
                              {isAnon ? 'Sign in to use' : `Requires ${model.tier === 'max' ? 'Max' : 'Pro'}`}
                            </span>
                          ) : exhausted ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-muted-foreground">
                              <TriangleAlert className="size-3" />
                              Daily limit reached
                            </span>
                          ) : (
                            model.description
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center gap-1 text-muted-foreground/35 mr-1">
                        {model.capabilities.reasoning && (
                          <Tooltip>
                            <TooltipTrigger render={<span className="flex" />}>
                              <Brain className="size-3.5 hover:text-muted-foreground transition-colors" />
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={5}>
                              Reasoning
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {model.capabilities.toolCalling && (
                          <Tooltip>
                            <TooltipTrigger render={<span className="flex" />}>
                              <Wrench className="size-3.5 hover:text-muted-foreground transition-colors" />
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={5}>
                              Tool Calling
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {model.capabilities.vision && (
                          <Tooltip>
                            <TooltipTrigger render={<span className="flex" />}>
                              <Eye className="size-3.5 hover:text-muted-foreground transition-colors" />
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={5}>
                              Vision
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {model.capabilities.pdf && (
                          <Tooltip>
                            <TooltipTrigger render={<span className="flex" />}>
                              <FileText className="size-3.5 hover:text-muted-foreground transition-colors" />
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={5}>
                              PDF Uploads
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>

                      {!locked && (
                        <button
                          type="button"
                          onClick={(e) => toggleStar(model.value, e)}
                          className={cn(
                            'p-0.5 rounded text-muted-foreground/35 hover:text-primary transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-ring/45',
                            isStarred ? 'text-primary opacity-100' : 'opacity-0 group-hover/item:opacity-100',
                          )}
                          title={isStarred ? 'Remove from Starred' : 'Add to Starred'}
                        >
                          <Star className={cn('size-3.5', isStarred && 'fill-primary')} />
                        </button>
                      )}

                      {locked && (
                        <div className="w-4 flex items-center justify-center shrink-0">
                          <Lock className="size-3.5 text-muted-foreground/80" />
                        </div>
                      )}
                      {exhausted && (
                        <div className="w-4 flex items-center justify-center shrink-0">
                          <TriangleAlert className="size-3.5 text-muted-foreground/80" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border/30 px-3.5 py-2.5 bg-muted/15 shrink-0 select-none">
          <span className="text-[11px] text-muted-foreground/60 font-semibold">
            {displayModels.length} {displayModels.length === 1 ? 'model' : 'models'}
          </span>
        </div>
      </div>
    </TooltipProvider>
  )

  if (embedded) {
    return <div className="h-full min-h-0">{renderContent()}</div>
  }

  const TriggerButton = React.forwardRef<
    HTMLButtonElement,
    React.ComponentPropsWithoutRef<'button'>
  >((props, ref) => {
    return (
      <button
        ref={ref}
        type="button"
        data-onboarding-model-selector
        className={cn(
          'group flex h-8 items-center justify-between gap-1.5 rounded-lg bg-muted/40 hover:bg-muted/80 text-muted-foreground hover:text-foreground border border-border/20 px-2 text-xs font-semibold transition-colors duration-150 select-none max-w-[104px] sm:max-w-[150px] md:max-w-[170px] lg:max-w-[220px] w-auto shrink-0 outline-none focus-visible:ring-1.5 focus-visible:ring-ring/45 cursor-pointer shadow-sm',
          open && 'bg-muted text-foreground border-border/40',
          props.className,
        )}
        {...props}
      >
        <div className="flex items-center gap-2 min-w-0 truncate">
          <div className="flex size-5 shrink-0 items-center justify-center rounded bg-background/80 border border-border/20 shadow-sm">
            <ProviderLogo providerId={selected.providerId} className="size-3.5" />
          </div>
          <span className="text-[12.5px] font-semibold text-foreground truncate leading-none">
            {selected.label}
          </span>
          {selected.wildcard && (
            <span className="flex items-center text-muted-foreground shrink-0">
              <Flame className="size-3" />
            </span>
          )}
        </div>
        <ChevronDown
          className={cn(
            'size-3.5 opacity-55 transition-transform duration-150 shrink-0',
            open && 'rotate-180',
          )}
        />
      </button>
    )
  })
  TriggerButton.displayName = 'TriggerButton'

  return (
    <>
      {isMobile ? (
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerTrigger render={<TriggerButton />} />
          <DrawerContent className="max-h-[85vh] h-[80vh] flex flex-col p-0 overflow-hidden bg-popover border-t border-border shadow-2xl rounded-t-2xl">
            <DrawerHeader className="px-4 py-3 border-b border-border/40 shrink-0 flex items-center justify-between">
              <DrawerTitle className="text-sm font-semibold flex items-center gap-2">
                <Cpu className="size-4.5 text-primary stroke-[2]" />
                Select Model
              </DrawerTitle>
            </DrawerHeader>
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">{renderContent()}</div>
          </DrawerContent>
        </Drawer>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={<TriggerButton />} />
          <PopoverContent
            className="w-[390px] h-[350px] p-0 font-sans rounded-2xl bg-popover border border-border shadow-lg overflow-hidden animate-in fade-in-50 zoom-in-95 duration-200"
            align="end"
            side="top"
            sideOffset={8}
          >
            {renderContent()}
          </PopoverContent>
        </Popover>
      )}
    </>
  )
}