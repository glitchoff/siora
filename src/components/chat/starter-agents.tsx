'use client'

import { useEffect, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowUpRight, Clock, Pin } from 'lucide-react'
import { useChatStore, prefetchThread } from '#/lib/stores/chat'
import { useUserStore } from '#/lib/use-user'
import { goToThread } from '#/lib/router'
import { getStarterModes } from '#/lib/modes/catalog'
import { touchRecentAgent, getRecentAgentIds } from '#/lib/modes/recent-agents'
import { faviconUrl } from '#/lib/mcp/catalogue'
import {
  loadAppSuggestions,
  pickAppSuggestion,
  seed,
  type AppSuggestion,
} from '#/lib/app-suggestion'

/** Two agents on top. */
const HOT_COUNT = 2
/** Then two pinned threads. */
const PINNED_COUNT = 2
/** Then the single most recent thread. */
const LAST_COUNT = 1

/**
 * One rotating app suggestion, last in the list.
 *
 * The front door only ever showed things you had already used. That is honest,
 * but it means a new account sees two agents and nothing else, and a returning
 * one never learns that /apps exists. This row is the one place the page says
 * "there is more than this" without becoming an advert: one app, and it rotates.
 *
 * Skills rotated through the same slot for a while and are gone for now: a skill
 * is something an agent picks up mid-task, not something you open from here, so
 * listing one promised an action this row cannot take.
 *
 * The picking lives in `#/lib/app-suggestion` so the catalogue import stays out
 * of this component's first chunk and is fetched at most once per session.
 */

/** "2m", "4h", "3d", "Oct 3" — short, and unambiguous past a month. */
function relativeTime(iso: string | undefined): string {
  if (!iso) return ''
  const then = Date.parse(iso)
  if (!Number.isFinite(then)) return ''
  const mins = Math.round((Date.now() - then) / 60000)
  if (mins < 1) return 'now'
  if (mins < 60) return `${mins}m`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  // "1mo" next to "1m" reads as the same thing, so switch to a date instead.
  if (days < 30) return `${days}d`
  return new Date(then).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/**
 * The front door's one list: what you can start, and what you were doing.
 *
 * Agents and recent threads used to be two separate blocks with two headings
 * and two visual languages, which made a page of four rows look like a page of
 * four sections. They answer the same question ("what do I open next"), so they
 * share one list, one row shape and one rhythm. A quiet divider separates the
 * two kinds; nothing else does.
 *
 * Agents: two hot (what this account actually opens, from the same
 * `recent-agents` tracker the agent pages write) and one wildcard drawn from the
 * curated starters, seeded per day so it holds within a visit and changes
 * tomorrow. A first-time visitor has no history, so the hot slots come from the
 * curated head of `STARTER_MODE_ORDER`.
 *
 * Threads: pinned first, then most recently touched. The DB already orders this
 * way, but the store is also patched locally (rename, pin, new thread), so the
 * sort is repeated here to keep the list correct whatever order it arrives in.
 *
 * Guests get no threads, and an account with no history gets no divider: the
 * list is whatever is actually true for this visitor.
 */
export function StarterAgents() {
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)
  const allThreads = useChatStore((s) => s.allThreads)
  const user = useUserStore((s) => s.user)
  const pool = getStarterModes()

  const chosen = useMemo(() => {
    if (pool.length === 0) return []

    const recent = getRecentAgentIds()
    const byId = new Map(pool.map((m) => [m.id, m]))

    // Two agents: what this account actually opens, topped up from the curated
    // order for a visitor with no history yet.
    const hot: typeof pool = []
    for (const id of recent) {
      const m = byId.get(id)
      if (m && !hot.some((h) => h.id === m.id)) hot.push(m)
      if (hot.length === HOT_COUNT) break
    }
    for (const m of pool) {
      if (hot.length === HOT_COUNT) break
      if (!hot.some((h) => h.id === m.id)) hot.push(m)
    }
    return hot
  }, [pool])

  const threads = useMemo(() => {
    if (!user || user.anon) return { middle: [], latest: [] }
    const usable = allThreads
      .filter((t) => t.title?.trim())
      .slice()
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))

    // Two pinned, then the single most recent thread that is not already in
    // the pinned pair. Five rows in total across both kinds, which is the whole
    // list: a suggestion list longer than a glance stops being a suggestion.
    // "Pinned" only matters when there is one, so the two middle slots go to
    // pinned threads first and fall back to the next most recent, which keeps
    // the list five long whether or not anything is pinned.
    const pinned = usable.filter((t) => t.pinned).slice(0, PINNED_COUNT)
    const pinnedIds = new Set(pinned.map((t) => t.id))
    const fill = usable.filter((t) => !pinnedIds.has(t.id))
    const middle = [...pinned, ...fill.slice(0, PINNED_COUNT - pinned.length)]
    const middleIds = new Set(middle.map((t) => t.id))
    const latest = usable.filter((t) => !middleIds.has(t.id)).slice(0, LAST_COUNT)

    return { middle, latest }
  }, [allThreads, user])

  const rows = [...threads.middle, ...threads.latest]

  // Warm the catalogue after paint, then compute the suggestion. Doing it in an
  // effect keeps the module import out of the front door's initial chunk while
  // still producing a row on the first visit, not the second.
  const [apps, setApps] = useState<AppSuggestion[] | null>(null)
  useEffect(() => {
    let cancelled = false
    void loadAppSuggestions().then((list) => {
      if (!cancelled) setApps(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // The rotation is seeded by the minute, so the row only changes if something
  // re-renders. A minute tick keeps a long-open tab honest without waking more
  // often than the seed can change.
  const [minute, setMinute] = useState(() => seed())
  useEffect(() => {
    const id = setInterval(() => setMinute(seed()), 60_000)
    return () => clearInterval(id)
  }, [])

  const suggestion = useMemo(
    () => (apps ? pickAppSuggestion(apps, minute) : null),
    // `minute` is the seed the pick depends on, so it belongs in the deps.
    [apps, minute],
  )

  if (chosen.length === 0 && rows.length === 0) return null

  function start(modeId: string, prompt: string) {
    setSelectedMode(modeId)
    touchRecentAgent(modeId)
    const title = prompt.length > 50 ? `${prompt.slice(0, 47)}...` : prompt
    goToThread({ threadId: crypto.randomUUID(), title, pendingMessage: { text: prompt } })
  }

  return (
    <nav aria-label="Start a chat" className="w-full">
      <ul className="flex flex-col gap-1">
        {chosen.map((mode) => {
          const Icon = mode.icon
          return (
            <li key={mode.id}>
              <button
                type="button"
                onClick={() => start(mode.id, mode.starterPrompt ?? '')}
                title={mode.tagline}
                className="group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {/* One icon column, one size: the glyph sits on the same x in
                    every row, and the text starts on one line. */}
                <Icon
                  size={18}
                  className="size-[18px] shrink-0 text-muted-foreground transition-colors duration-150 group-hover:text-foreground"
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-sm text-foreground/85 transition-colors group-hover:text-foreground">
                  {mode.name}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground/0 transition-colors duration-150 group-hover:text-muted-foreground/70">
                  {mode.tagline}
                </span>
                <ArrowUpRight
                  size={16}
                  className="size-4 shrink-0 text-muted-foreground/0 transition-colors duration-150 group-hover:text-muted-foreground"
                  aria-hidden
                />
              </button>
            </li>
          )
        })}

        {rows.length > 0 && chosen.length > 0 && (
          <li aria-hidden className="my-1 h-px bg-border/60" />
        )}

        {rows.map((thread) => (
          <li key={thread.id}>
            <button
              type="button"
              onClick={() => {
                // Warm the store before navigating, exactly as the sidebar does.
                // Without this the chat page mounts against an empty cache and
                // renders a blank thread until its own fetch resolves, which is
                // what made these rows look like they opened nothing.
                void prefetchThread(thread.id)
                goToThread({ threadId: thread.id, title: thread.title ?? '' })
              }}
              className="group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {thread.pinned ? (
                <Pin size={18} className="size-[18px] shrink-0 text-muted-foreground" aria-label="Pinned" />
              ) : (
                <Clock size={18} className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span className="min-w-0 flex-1 truncate text-sm text-foreground/85 transition-colors group-hover:text-foreground">
                {thread.title}
              </span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {relativeTime(thread.updatedAt)}
              </span>
            </button>
          </li>
        ))}

        {/* The one rotating suggestion, last: a featured app, changing by the
            minute. It sits after your own work because it is the least personal
            thing here, and it links out rather than starting a thread.

            The catalogue loads after paint, so this slot holds its shape with a
            quiet skeleton instead of appearing late. A row that pops in shifts
            everything below it and reads as a flash. */}
        <li aria-hidden={suggestion ? undefined : true}>
          {suggestion ? (
            <Link
              to="/apps"
              title={suggestion.detail}
              className="group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex size-[18px] shrink-0 items-center justify-center">
                <img
                  src={faviconUrl(suggestion.url, 64)}
                  alt=""
                  loading="lazy"
                  className="size-4 object-contain opacity-70 transition-opacity duration-150 group-hover:opacity-100"
                />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-foreground/85 transition-colors group-hover:text-foreground">
                {suggestion.name}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground/0 transition-colors duration-150 group-hover:text-muted-foreground/70">
                Connect
              </span>
              <ArrowUpRight
                size={16}
                className="size-4 shrink-0 text-muted-foreground/0 transition-colors duration-150 group-hover:text-muted-foreground"
                aria-hidden
              />
            </Link>
          ) : (
            <div className="flex items-center gap-3 px-3 py-2.5">
              <span className="size-[18px] shrink-0 rounded bg-muted-foreground/10" />
              <span className="h-3 w-28 rounded bg-muted-foreground/10" />
            </div>
          )}
        </li>
      </ul>
    </nav>
  )
}
