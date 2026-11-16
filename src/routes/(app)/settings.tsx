import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRightIcon,
  KeyRoundIcon,
  LogOutIcon,
  PaintbrushIcon,
  PuzzleIcon,
  SearchIcon,
  ShieldIcon,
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
import { ByokTab } from '#/components/settings/tabs/byok-tab'
import { PrivacyTab } from '#/components/settings/tabs/privacy-tab'
import { noindexHead } from '#/lib/head'

export const Route = createFileRoute('/(app)/settings')({
  head: () => noindexHead('/settings', 'Settings - Siora'),
  component: SettingsPage,
})

type SettingsTab = 'general' | 'appearance' | 'privacy' | 'integrations' | 'byok' | 'account'

const TABS: { id: SettingsTab; label: string; icon: React.ElementType }[] = [
  { id: 'general', label: 'General', icon: SlidersIcon },
  { id: 'appearance', label: 'Appearance', icon: PaintbrushIcon },
  { id: 'privacy', label: 'Privacy', icon: ShieldIcon },
  { id: 'integrations', label: 'Integrations', icon: PuzzleIcon },
  { id: 'byok', label: 'Your models', icon: KeyRoundIcon },
  { id: 'account', label: 'Account', icon: UserIcon },
]

const TAB_LABELS: Record<SettingsTab, string> = TABS.reduce(
  (acc, t) => ({ ...acc, [t.id]: t.label }),
  {} as Record<SettingsTab, string>,
)

const SETTINGS_INDEX: { tab: SettingsTab; label: string; keywords: string }[] = [
  { tab: 'general', label: 'Your name', keywords: 'name rename display name greeting profile change account' },
  { tab: 'general', label: 'Location & weather', keywords: 'location weather gps dashboard city enable' },
  { tab: 'general', label: 'Memory', keywords: 'memory remember preferences personal details across chats' },
  { tab: 'general', label: 'Reasoning timer', keywords: 'timer elapsed time reasoning thinking tool steps hide show' },
  { tab: 'appearance', label: 'Theme', keywords: 'theme dark light mode color scheme' },
  { tab: 'appearance', label: 'Background', keywords: 'background image wallpaper new chat home picture' },
  { tab: 'appearance', label: 'Font size', keywords: 'font size text typography bigger smaller' },
  { tab: 'appearance', label: 'Chat outline', keywords: 'outline dot rail jump between user messages beta' },
  { tab: 'privacy', label: 'Profile picture', keywords: 'avatar photo picture image profile picture url device upload hide gummy bear privacy' },
  { tab: 'integrations', label: 'Skills', keywords: 'skills pdf pptx docx word powerpoint sandbox enable disable search' },
  { tab: 'integrations', label: 'MCP tool policies', keywords: 'mcp connector tools policy always deny approval block allow' },
  { tab: 'byok', label: 'Your models', keywords: 'byok bring your own key api key provider openai anthropic nvidia openrouter groq gemini mistral xai cloudflare custom model' },
  { tab: 'account', label: 'Personal profile', keywords: 'name email account id copy verified login method member since' },
]

function searchSettings(query: string) {
  const q = query.toLowerCase().trim()
  if (!q) return []
  const words = q.split(/\s+/)
  return SETTINGS_INDEX.filter((item) => {
    const hay = `${item.label} ${item.keywords}`.toLowerCase()
    return words.every((w) => hay.includes(w))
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
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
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
              setActive((i) => Math.min(i + 1, results.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((i) => Math.max(i - 1, 0))
            }
          }}
          placeholder="Search settings"
          className="h-9 w-full rounded-lg pr-9 pl-8 text-sm"
          aria-label="Search settings"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              updateQuery('')
              setOpen(false)
            }}
            aria-label="Clear search"
            className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <XIcon className="size-4" />
          </button>
        )}
      </div>

      {showResults && (
        <div
          role="listbox"
          aria-label="Search results"
          className="absolute top-full right-0 left-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border bg-popover py-1 shadow-md"
        >
          {results.length === 0 ? (
            <p className="px-3 py-3 text-center text-sm text-muted-foreground">
              No settings match “{query.trim()}”
            </p>
          ) : (
            results.map((r, i) => {
              const TabIcon = TABS.find((t) => t.id === r.tab)?.icon
              return (
                <button
                  key={`${r.tab}-${r.label}`}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => jumpTo(r.tab)}
                  className={cn(
                    'flex w-full items-center gap-2 px-3 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset',
                    i === active ? 'bg-muted' : 'hover:bg-muted/60',
                  )}
                >
                  {TabIcon && <TabIcon className="size-4 shrink-0 text-muted-foreground" />}
                  <span className="flex-1 truncate text-sm text-foreground">{r.label}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{TAB_LABELS[r.tab]}</span>
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground/60" />
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Settings shares the app sidebar's instrument: a plain list, no card. The
 * current section is the only thing wearing the accent — the same 2px lagoon
 * left rule and 12% fill the sidebar's active row uses. Below `md` the list
 * turns into a horizontal strip so every section stays reachable on a phone.
 */
const SECTION_ROW =
  'flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:h-9 md:w-full'
const SECTION_ROW_ACTIVE =
  'bg-[var(--lagoon)]/12 font-medium text-foreground shadow-[inset_2px_0_0_0_var(--lagoon)]'
const SECTION_ROW_IDLE = 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'

function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    // `?tab=` deep link. The greeting's double-click easter egg uses it to land
    // on General, where the rename field lives.
    if (typeof window === 'undefined') return 'general'
    const t = new URLSearchParams(window.location.search).get('tab')
    return TABS.some((x) => x.id === t) ? (t as SettingsTab) : 'general'
  })
  const { user } = useUser()

  return (
    // One scroll container: the app shell already scrolls on non-chat routes,
    // so the page only lays out. No `h-full`/`overflow-y-auto` here — an inner
    // scroller inside a scrolling shell is a second scrollbar, and on a phone
    // `h-full` of an auto-height parent did nothing at all.
    //
    // Desktop: the rail is sticky to the top of the scroll area and exactly as
    // tall as the viewport, so it stays put while a long tab (Your models) scrolls
    // past it. `self-start` keeps it from stretching to the content's height —
    // stretching made it a tall empty column with the nav scrolled off the top.
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="shrink-0 border-b border-border md:sticky md:top-0 md:flex md:h-dvh md:w-52 md:flex-col md:self-start md:border-r md:border-b-0">
        {/* Desktop: the rail fills the column and the account sits at its
            foot. It does not scroll on its own — the shell does. */}
        <div className="flex flex-col gap-4 p-4 md:min-h-0 md:flex-1 md:justify-between md:gap-6">
          <div className="flex flex-col gap-4">
            <div className="hidden md:block">
              <SettingsSearch onJump={setActiveTab} />
            </div>

            {/* Below md: one horizontal strip, every section reachable, 44px
                tall rows and `thin-scrollbar` so the overflow is discoverable
                without a visible bar eating the strip's height. */}
            <nav
              aria-label="Settings sections"
              className="thin-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 md:mx-0 md:flex-col md:overflow-visible md:px-0"
            >
              {TABS.map((tab) => {
                const Icon = tab.icon
                const active = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(SECTION_ROW, active ? SECTION_ROW_ACTIVE : SECTION_ROW_IDLE)}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                )
              })}
            </nav>
          </div>

          <AccountMiniCard user={user} className="hidden md:flex" />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mx-auto flex max-w-2xl flex-col gap-6 p-4 sm:p-6 md:p-8">
          {activeTab === 'general' && <GeneralTab />}
          {activeTab === 'appearance' && <AppearanceTab />}
          {activeTab === 'privacy' && <PrivacyTab />}
          {activeTab === 'integrations' && <IntegrationsTab />}
          {activeTab === 'byok' && <ByokTab />}
          {activeTab === 'account' && <AccountTab />}
        </div>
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
    <div className={cn('items-center gap-3 border-t border-border pt-4', className)}>
      {user.image ? (
        <img src={user.image} alt="" className="size-8 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
          {name.charAt(0).toUpperCase()}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm text-foreground">{name}</span>
        {user.email && (
          <span className="truncate text-xs text-muted-foreground">{user.email}</span>
        )}
      </div>
      {user.anon ? (
        <button
          type="button"
          onClick={() => useAuthModal.getState().open()}
          className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-[var(--lagoon-deep)] transition-colors hover:bg-[var(--lagoon)]/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Sign in
        </button>
      ) : (
        <LogOutIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      )}
    </div>
  )
}
