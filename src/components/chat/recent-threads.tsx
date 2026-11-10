'use client'

import { useMemo } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { useChatStore } from '#/lib/stores/chat'
import { useUserStore } from '#/lib/use-user'
import { goToThread } from '#/lib/router'

const MAX_SHOWN = 3

/** "2m", "4h", "3d", "1mo" — short enough for a one-line row. */
function relativeTime(iso: string | number | undefined): string {
  if (!iso) return ''
  const then = typeof iso === 'number' ? iso : Date.parse(iso)
  if (!Number.isFinite(then)) return ''
  const mins = Math.round((Date.now() - then) / 60000)
  if (mins < 1) return 'now'
  if (mins < 60) return `${mins}m`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days}d`
  const months = Math.round(days / 30)
  // "1mo" next to "1m" reads as the same thing at a glance, so anything past a
  // month switches to a date — unambiguous, and the exact day is more useful
  // than a rounded month count.
  if (months >= 2) {
    return new Date(then).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  }
  return '1mo'
}

/**
 * "Pick up where you left off" — the last few threads, above the composer.
 *
 * Reads the zustand store only. The sidebar already fetches the thread list and
 * warm-starts it from sessionStorage, so this costs no request and paints with
 * whatever is already there. It is deliberately the *last* thing on the screen:
 * a returning user wants their work, a new user has nothing here and sees
 * nothing, which is the correct state rather than an empty box.
 */
export function RecentThreads() {
  const allThreads = useChatStore((s) => s.allThreads)
  const user = useUserStore((s) => s.user)

  const recent = useMemo(() => {
    return allThreads
      .filter((t) => t.title?.trim())
      .slice(0, MAX_SHOWN)
  }, [allThreads])

  // Guests have no history, and a signed-in user with none should not be told
  // about a feature they have not used yet.
  if (!user || user.anon || recent.length === 0) return null

  return (
    <section aria-label="Recent chats" className="w-full">
      <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
        Pick up where you left off
      </h2>
      <ul className="flex flex-col gap-1">
        {recent.map((thread) => (
          <li key={thread.id}>
            <button
              type="button"
              onClick={() =>
                goToThread({ threadId: thread.id, title: thread.title ?? '' })
              }
              className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0 flex-1 truncate text-[13px] text-foreground/80 group-hover:text-foreground">
                {thread.title}
              </span>
              <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/60">
                {relativeTime(thread.updatedAt)}
              </span>
              <ArrowUpRight
                size={13}
                className="shrink-0 text-muted-foreground/0 transition-colors duration-150 group-hover:text-muted-foreground"
                aria-hidden
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
