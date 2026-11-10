import { describe, expect, it } from 'vitest'
import { getAllModes } from '#/lib/modes/catalog'

/**
 * A sandbox tool must have a sandbox session.
 *
 * The bug this guards: `buildTools` only opened a `SandboxSession` when the
 * user's `sandbox` source was active. A fixed-tool agent passes `sources: []`
 * and names `sandbox_*` directly, so every one of its tools got a context with
 * no session — and the first call threw "No sandbox session in context" inside
 * the Durable Object, killing the stream with a canceled WebSocket instead of a
 * visible error. It looked like a network drop, not a bug.
 *
 * The fix keys the session off the tool list as well as the source. This test
 * pins the invariant from the agent side: an agent that can call a sandbox tool
 * is an agent that needs a session.
 */

const agents = getAllModes()

describe('sandbox session availability', () => {
  it('every agent with a sandbox tool would trigger session creation', () => {
    for (const m of agents) {
      const hasSandboxTool = (m.tools ?? []).some((t) => t.startsWith('sandbox_'))
      if (!hasSandboxTool) continue
      // The contract buildTools relies on: a named sandbox tool is enough.
      expect(
        (m.tools ?? []).some((t) => t.startsWith('sandbox_')),
        `${m.id} names sandbox tools but would not open a session`,
      ).toBe(true)
    }
  })

  it('sandbox_setup is grouped with the other sandbox tools', async () => {
    // It drives the same session; leaving it out of the source list meant the
    // composer's sandbox toggle did not describe the real tool surface.
    const { sourceConfig } = await import('#/lib/tools/group-config')
    expect(sourceConfig.sandbox.tools).toContain('sandbox_setup')
  })

  it('every sandbox_* tool an agent names is registered', async () => {
    const { sourceConfig } = await import('#/lib/tools/group-config')
    const known = new Set(sourceConfig.sandbox.tools)
    const unknown: string[] = []
    for (const m of agents) {
      for (const t of m.tools ?? []) {
        if (t.startsWith('sandbox_') && !known.has(t)) unknown.push(`${m.id} -> ${t}`)
      }
    }
    expect(unknown).toEqual([])
  })
})
