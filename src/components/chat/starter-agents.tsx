'use client'

import { useChatStore } from '#/lib/stores/chat'
import { goToThread } from '#/lib/router'
import { getStarterModes } from '#/lib/modes/catalog'
import { touchRecentAgent } from '#/lib/modes/recent-agents'

/**
 * The first screen's entry points.
 *
 * Each agent is a card, not a word in a list. The previous version was a single
 * run-on sentence of names separated by middots, which read as filler: you could
 * not tell what any of them did without clicking. A card carries the agent's own
 * icon and its one-line promise, so the row answers "what can this thing do"
 * before the click instead of after it.
 *
 * Still deliberately quiet: no gradients, no glow, no second heading competing
 * with the greeting. A hairline border, a surface that steps up on hover.
 *
 * One click starts that agent's chat with its starter prompt already sent,
 * through the same `pendingMessage` path the composer and the agent page use.
 */
export function StarterAgents() {
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)
  const modes = getStarterModes().slice(0, 4)

  if (modes.length === 0) return null

  function start(modeId: string, prompt: string) {
    setSelectedMode(modeId)
    touchRecentAgent(modeId)
    const title = prompt.length > 50 ? `${prompt.slice(0, 47)}...` : prompt
    goToThread({ threadId: crypto.randomUUID(), title, pendingMessage: { text: prompt } })
  }

  return (
    <nav aria-label="Agents" className="w-full">
      {/* Four across, sharing the composer's width so the whole screen sits on
          one axis. At ~672px each card gets ~160px, which fits a full name and a
          two-line promise without truncating. */}
      <ul className="grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4">
        {modes.map((mode) => {
          const Icon = mode.icon
          return (
            <li key={mode.id}>
              <button
                type="button"
                onClick={() => start(mode.id, mode.starterPrompt ?? '')}
                title={mode.starterPrompt}
                className="group flex h-full w-full flex-col items-start gap-2.5 rounded-xl border border-border/60 bg-card/40 p-3 text-left transition-colors duration-150 hover:border-border hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon
                  size={16}
                  className="shrink-0 text-muted-foreground transition-colors duration-150 group-hover:text-foreground"
                  aria-hidden
                />
                {/* One line for the name, two for the promise. `min-h` reserves
                    the second line on every card so a tagline that wraps does
                    not make its card taller than the rest of the row. */}
                <span className="w-full truncate text-[13px] font-medium leading-tight text-foreground">
                  {mode.name}
                </span>
                <span className="line-clamp-2 min-h-[2.4em] w-full text-[11.5px] leading-snug text-muted-foreground">
                  {mode.tagline}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
