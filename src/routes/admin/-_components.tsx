/**
 * Shared building blocks for the admin tabs.
 *
 * Small enough to live beside the routes, but kept in one file so the stat
 * tiles, page header and empty state stay consistent across tabs instead of
 * drifting per-page.
 */
import type { ReactNode } from 'react'
import { Loader2Icon, SearchIcon } from 'lucide-react'
import { Badge } from '#/components/ui/badge'

/** One number tile. Renders an em dash until data arrives (see streaming). */
export function Stat({
  label,
  value,
  prefix,
  accent,
  format,
}: {
  label: string
  value: number | null | undefined
  prefix?: string
  accent?: boolean
  format?: (n: number) => string
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={`mt-1 text-xl font-medium tabular-nums ${
          accent ? 'text-[var(--lagoon-deep)]' : 'text-foreground'
        }`}
      >
        {value === null || value === undefined
          ? '—'
          : `${prefix ?? ''}${format ? format(value) : value.toLocaleString()}`}
      </p>
    </div>
  )
}

/** The grid that stat tiles sit in. */
export function StatGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {children}
    </div>
  )
}

/** Page title + subtitle. */
export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {action}
    </div>
  )
}

/** Standard page padding + max width, so every tab lines up. */
export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-6 overflow-y-auto bg-background p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">{children}</div>
    </div>
  )
}

/** The bordered card that wraps a table. */
export function Panel({
  title,
  count,
  action,
  children,
}: {
  title: string
  count?: number
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--card)]">
      <div className="flex flex-col gap-3 border-b border-[var(--line)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-sm font-medium">
          {title}{' '}
          {count !== undefined && (
            <span className="font-normal text-muted-foreground tabular-nums">
              {count}
            </span>
          )}
        </h2>
        {action}
      </div>
      {children}
    </div>
  )
}

/** Search input, wired to a zustand-backed value. */
export function SearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <div className="relative w-full sm:w-64">
      <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-lg border border-[var(--line)] bg-background pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-[var(--lagoon)] focus-visible:ring-2 focus-visible:ring-[var(--lagoon)]/30"
      />
    </div>
  )
}

/** Inline spinner for a section whose data is still streaming in. */
export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
      <Loader2Icon className="size-4 animate-spin" />
      {label}
    </div>
  )
}

export interface FilterOption {
  key: string
  label: string
}

/**
 * A row of toggle chips that filter a table.
 *
 * `active` is the currently selected key, or `null` for "no filter". Clicking the
 * active chip clears it, so there is always a way back to the full list without a
 * separate Reset button.
 */
export function FilterChips({
  options,
  active,
  onChange,
}: {
  options: FilterOption[]
  active: string | null
  onChange: (key: string | null) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter">
      {options.map((o) => {
        const isActive = active === o.key
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(isActive ? null : o.key)}
            className={`h-8 rounded-lg border px-3 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-[var(--lagoon)]/30 focus-visible:outline-none ${
              isActive
                ? 'border-[var(--lagoon)] bg-[var(--lagoon)]/10 font-medium text-foreground'
                : 'border-[var(--line)] text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Shown when a table has rows upstream but the filter matched none. */
export function NoMatches({ message = 'No matches.' }: { message?: string }) {
  return (
    <div className="py-8 text-center text-sm text-muted-foreground">
      {message}
    </div>
  )
}

/**
 * Plan pill. Non-active plans keep their real status in the label — an admin
 * looking at this table usually cares about *why* someone isn't paying, so
 * "cancelled" is information a plain "pro" badge would throw away.
 */
export function PlanBadge({
  plan,
  status,
}: {
  plan: string | null
  status: string | null
}) {
  if (!plan || plan === 'free') {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        Free
      </Badge>
    )
  }
  const active = status === 'active'
  return (
    <Badge
      variant={active ? 'default' : 'outline'}
      className={active ? 'bg-[var(--lagoon)]/15 text-[var(--lagoon-deep)]' : ''}
    >
      {plan}
      {active ? '' : ` · ${status ?? 'unknown'}`}
    </Badge>
  )
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}