'use client'

import { useChatStore } from '#/lib/stores/chat'
import { goToThread } from '#/lib/router'
import { getStarterModes } from '#/lib/modes/catalog'
import { touchRecentAgent } from '#/lib/modes/recent-agents'

/**
 * The first screen's entry points.
 *
 * Deliberately quiet. The composer is the product and Siora is the default, so
 * this is a suggestion line, not a menu: a muted sentence of agent names, no
 * cards, no icons, no second heading competing with the greeting. It exists so
 * a newcomer can see the roster without being told to pick from it.
 *
 * One click starts that agent's chat with its starter prompt already sent,
 * through the same `pendingMessage` path the composer and the agent page use.
 */
export function StarterAgents() {
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)
  const modes = getStarterModes()

  if (modes.length === 0) return null

  function start(modeId: string, prompt: string) {
    setSelectedMode(modeId)
    touchRecentAgent(modeId)
    const title = prompt.length > 50 ? `${prompt.slice(0, 47)}...` : prompt
    goToThread({ threadId: crypto.randomUUID(), title, pendingMessage: { text: prompt } })
  }

  return (
    <nav aria-label="Agents" className="w-full">
      <ul className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1 text-[12.5px] text-muted-foreground">
        <li aria-hidden className="text-muted-foreground/50">
          Or try
        </li>
        {modes.map((mode, i) => (
          <li key={mode.id} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => start(mode.id, mode.starterPrompt ?? '')}
              title={mode.starterPrompt}
              className="tap-44 rounded px-1 py-1.5 text-foreground/70 underline decoration-transparent underline-offset-[3px] transition-colors hover:text-foreground hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {mode.name}
            </button>
            {i < modes.length - 1 && (
              <span aria-hidden className="text-muted-foreground/30">
                ·
              </span>
            )}
          </li>
        ))}
      </ul>
    </nav>
  )
}
