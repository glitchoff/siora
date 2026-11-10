'use client'

import { useMemo } from 'react'
import { ArrowUpRight, Clock, Pin } from 'lucide-react'
import { useChatStore } from '#/lib/stores/chat'
import { useUserStore } from '#/lib/use-user'
import { goToThread } from '#/lib/router'
import { getStarterModes } from '#/lib/modes/catalog'
import { touchRecentAgent, getRecentAgentIds } from '#/lib/modes/recent-agents'

/** Two that follow you, one that rotates. */
const HOT_COUNT = 2
/** How many past threads join the same list. */
const MAX_RECENT_THREADS = 3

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

    // Hot: recent first, topped up from the curated order for a new visitor.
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

    // Wildcard: one from the remainder, stable for the day.
    const rest = pool.filter((m) => !hot.some((h) => h.id === m.id))
    if (rest.length === 0) return hot

    const day = new Date().toDateString()
    let h = 0
    for (let i = 0; i < day.length; i++) h = (h * 31 + day.charCodeAt(i)) >>> 0
    const wildcard = rest[h % rest.length]!

    return [...hot, wildcard]
  }, [pool])

  const threads = useMemo(() => {
    if (!user || user.anon) return []
    return allThreads
      .filter((t) => t.title?.trim())
      .slice()
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
        return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      })
      .slice(0, MAX_RECENT_THREADS)
  }, [allThreads, user])

  if (chosen.length === 0 && threads.length === 0) return null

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

        {threads.length > 0 && chosen.length > 0 && (
          <li aria-hidden className="my-1 h-px bg-border/60" />
        )}

        {threads.map((thread) => (
          <li key={thread.id}>
            <button
              type="button"
              onClick={() => goToThread({ threadId: thread.id, title: thread.title ?? '' })}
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
      </ul>
    </nav>
  )
}
