import { describe, expect, it } from 'vitest'
import { getActiveModes, getStarterModes } from '#/lib/modes/catalog'

/**
 * The first screen (`/c/new`) is the only place most visitors learn what the
 * product does. These assertions guard the two ways it silently breaks: an
 * agent ships without a starter prompt (invisible), or one ships with a prompt
 * that is a description rather than a job (visible but useless).
 */
describe('first-screen entry points', () => {
  it('offers at least three agents', () => {
    expect(getStarterModes().length).toBeGreaterThanOrEqual(3)
  })

  it('every active agent declares a starter prompt', () => {
    const missing = getActiveModes()
      .filter((m) => !m.starterPrompt)
      .map((m) => m.id)
    expect(missing).toEqual([])
  })

  it('every starter prompt is a usable prompt, not a label', () => {
    for (const mode of getStarterModes()) {
      const prompt = mode.starterPrompt ?? ''
      // Long enough to be a sentence, and not just the agent's own name.
      expect(prompt.length, `${mode.id} prompt is too short`).toBeGreaterThan(20)
      expect(prompt.toLowerCase()).not.toBe(mode.name.toLowerCase())
    }
  })

  it('never offers an agent that the picker hides', () => {
    const active = new Set(getActiveModes().map((m) => m.id))
    for (const mode of getStarterModes()) expect(active.has(mode.id)).toBe(true)
  })
})
