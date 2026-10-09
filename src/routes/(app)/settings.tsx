import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useRef, useState, useEffect } from 'react'
import {
  ChevronRightIcon,
  LogOutIcon,
  PaintbrushIcon,
  PuzzleIcon,
  SearchIcon,
  SlidersIcon,
  UserIcon,
  XIcon,
} from 'lucide-react'
import { cn } from 'cn'
import { Input } from '#/components/ui/input'
import { useUser } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { GeneralTab } from '#/components/settings/tabs/general-tab'
import { AppearanceTab } from '#/components/settings/tabs/appearance-tab'
import { AccountTab } from '#/components/settings/tabs/account-tab'
import { IntegrationsTab } from '#/components/settings/tabs/integrations-tab'

export const Route = createFileRoute('/(app)/settings')({
  component: SettingsPage,
})

type SettingsTab = 'general' | 'appearance' | 'integrations' | 'account'

const TABS: { id: SettingsTab; label: string; icon: React.ElementType }[] = [
  { id: 'general', label: 'General', icon: SlidersIcon },
  { id: 'appearance', label: 'Appearance', icon: PaintbrushIcon },
  { id: 'integrations', label: 'Integrations', icon: PuzzleIcon },
  { id: 'account', label: 'Account', icon: UserIcon },
]

const TAB_LABELS: Record<SettingsTab, string> = TABS.reduce(
  (acc, t) => ({ ...acc, [t.id]: t.label }),
  {} as Record<SettingsTab, string>,
)

const SETTINGS_INDEX: { tab: SettingsTab; label: string; keywords: string }[] = [
  { tab: 'general', label: 'Location & weather', keywords: 'location weather gps dashboard city enable' },
  { tab: 'general', label: 'Reasoning timer', keywords: 'timer elapsed time reasoning thinking tool steps hide show' },
  { tab: 'appearance', label: 'Theme', keywords: 'theme dark light mode color scheme' },
  { tab: 'appearance', label: 'Font size', keywords: 'font size text typography bigger smaller' },
  { tab: 'appearance', label: 'Chat outline', keywords: 'outline dot rail jump between user messages beta' },
  { tab: 'integrations', label: 'Skills', keywords: 'skills pdf pptx docx word powerpoint sandbox enable disable search' },
  { tab: 'integrations', label: 'MCP tool policies', keywords: 'mcp connector tools policy always deny approval block allow' },
  { tab: 'account', label: 'Personal profile', keywords: 'name email account id copy verified login method member since' },
]

function searchSettings(query: string) {
  const q = query.toLowerCase().trim()
  if (!q) return []
  const words = q.split(/\s+/)
  return SETTINGS_INDEX.filter(item => {
    const hay = `${item.label} ${item.keywords}`.toLowerCase()
    return words.every(w => hay.includes(w))
  }).slice(0, 8)
}

function SettingsSearch({ onJump }: { onJump: (tab: SettingsTab) => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => searchSettings(query), [query])

  const updateQuery = (v: string) => {
    setQuery(v)
    setActive(0)
  }

  useEffect(() => {
    if (!open) return
    const onDoc = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onDoc)
    return () => document.removeEventListener('pointerdown', onDoc)
  }, [open])

  const jumpTo = (tab: SettingsTab) => {
    onJump(tab)
    setQuery('')
    setOpen(false)
  }

  const showResults = open && query.trim() !== ''

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => {
            updateQuery(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[active]) {
              jumpTo(results[active].tab)
            } else if (e.key === 'Escape') {
              setQuery('')
              setOpen(false)
            } else if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive(i => Math.min(i + 1, results.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive(i => Math.max(i - 1, 0))
            }
          }}
          placeholder="Search settings..."
          className="h-9 w-full rounded-xl border-[var(--line)]/60 pl-9 pr-8 text-xs"
          aria-label="Search settings"
        />
        {query && (
          <button
            onClick={() => {
              updateQuery('')
              setOpen(false)
            }}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
          >
            <XIcon className="size-3.5" />
          </button>
        )}
      </div>

      {showResults && (
        <div
          role="listbox"
          aria-label="Search results"
          className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-[var(--line)]/60 bg-popover py-1 shadow-xl"
        >
          {results.length === 0 ? (
            <p className="px-3 py-3 text-center text-xs text-muted-foreground">
              No settings match “{query.trim()}”
            </p>
          ) : (
            results.map((r, i) => {
              const TabIcon = TABS.find(t => t.id === r.tab)?.icon
              return (
                <button
                  key={`${r.tab}-${r.label}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => jumpTo(r.tab)}
                  className={cn(
                    'flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors',
                    i === active ? 'bg-muted/60' : 'hover:bg-muted/40',
                  )}
                >
                  {TabIcon && <TabIcon className="size-3.5 shrink-0 text-muted-foreground" />}
                  <span className="flex-1 truncate text-xs font-medium text-foreground">
                    {r.label}
                  </span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {TAB_LABELS[r.tab]}
                  </span>
                  <ChevronRightIcon className="size-3 shrink-0 text-muted-foreground/50" />
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general')

  const handleTabChange = (tab: SettingsTab) => {
    setActiveTab(tab)
  }

  const { user } = useUser()

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-background p-4 sm:p-6 md:flex-row md:overflow-hidden md:gap-6">
      {/* Desktop sidebar navigation */}
      <div className="hidden w-64 shrink-0 flex-col gap-4 md:flex">
        <SettingsSearch onJump={handleTabChange} />
        <nav
          aria-label="Settings sections"
          className="flex flex-col gap-1 rounded-3xl border border-[var(--line)]/40 bg-[var(--surface)]/45 p-2 shadow-lg"
        >
          {TABS.map(tab => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs font-semibold transition-all duration-200 outline-none',
                  active
                    ? 'bg-[var(--lagoon)]/10 text-[var(--lagoon-deep)] shadow-sm'
                    : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{tab.label}</span>
                {active && <ChevronRightIcon className="ml-auto size-3.5 text-[var(--lagoon-deep)]" />}
              </button>
            )
          })}
        </nav>
        <AccountMiniCard user={user} className="mt-auto" />
      </div>

      {/* Right content pane */}
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto rounded-3xl border border-[var(--line)]/40 bg-[var(--surface)]/30 p-4 shadow-lg sm:p-6">
        {activeTab === 'general' && <GeneralTab />}
        {activeTab === 'appearance' && <AppearanceTab />}
        {activeTab === 'integrations' && <IntegrationsTab />}
        {activeTab === 'account' && <AccountTab />}
      </div>
    </div>
  )
}

function AccountMiniCard({
  user,
  className,
}: {
  user: ReturnType<typeof useUser>['user']
  className?: string
}) {
  const { loading } = useUser()
  if (loading || !user) return null
  const name = user.name || user.email || 'Account'
  return (
    <div className={cn('flex flex-col gap-4 rounded-3xl border border-[var(--line)]/40 bg-[var(--surface)]/45 p-4 shadow-lg', className)}>
      <div className="flex items-center gap-3.5">
        {user.image ? (
          <img src={user.image} alt="" className="size-11 rounded-full object-cover" />
        ) : (
          <span className="flex size-11 items-center justify-center rounded-full bg-[var(--lagoon)]/15 text-lg font-bold text-[var(--lagoon-deep)] shadow-inner">
            {name.charAt(0).toUpperCase()}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold leading-snug">{name}</span>
          <span className="truncate text-xs text-muted-foreground">{user.email}</span>
        </div>
        {user.anon ? (
          <button
            onClick={() => useAuthModal.getState().open()}
            className="shrink-0 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Sign In
          </button>
        ) : (
          <LogOutIcon className="size-4 shrink-0 text-muted-foreground" />
        )}
      </div>
    </div>
  )
}