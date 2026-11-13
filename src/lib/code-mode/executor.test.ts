/**
 * Ordering tests for the code-mode executor.
 *
 * The executor decides *when* a queued host call starts, never *whether* it
 * runs or in what order relative to its siblings. That distinction is the whole
 * contract: `Promise.all` must be parallel, plain `await`s must stay serial, and
 * a conditional call must not happen at all. These tests pin all three, because
 * the previous pump awaited each call to completion and quietly turned every
 * `Promise.all` into a sequential loop.
 */
import { describe, expect, it } from 'vitest'
import { createToolStore, executeCode, type HostTool } from './executor'

/** Records start/end times so overlap is measurable, not inferred. */
function recorder() {
  const events: { name: string, phase: 'start' | 'end', at: number }[] = []
  const tool = (name: string, ms: number): HostTool => async () => {
    events.push({ name, phase: 'start', at: Date.now() })
    await new Promise((r) => setTimeout(r, ms))
    events.push({ name, phase: 'end', at: Date.now() })
    return { name }
  }
  /** True when two calls were in flight at the same time. */
  const overlapped = (a: string, b: string) => {
    const aStart = events.find((e) => e.name === a && e.phase === 'start')!.at
    const aEnd = events.find((e) => e.name === a && e.phase === 'end')!.at
    const bStart = events.find((e) => e.name === b && e.phase === 'start')!.at
    return bStart < aEnd && bStart >= aStart
  }
  return { events, tool, overlapped }
}

const run = (code: string, tools: Record<string, HostTool>) =>
  executeCode(code, { tools: createToolStore(tools) })

describe('code-mode executor ordering', () => {
  it('runs Promise.all siblings in parallel', async () => {
    const r = recorder()
    const res = await run(
      `const [a, b] = await Promise.all([tools.slow({}), tools.fast({})])
       return [a.name, b.name]`,
      { slow: r.tool('slow', 120), fast: r.tool('fast', 120) },
    )
    expect(res.ok).toBe(true)
    expect(res.result).toEqual(['slow', 'fast'])
    // Both started before either finished.
    expect(r.overlapped('slow', 'fast')).toBe(true)
  })

  it('keeps sequential awaits sequential', async () => {
    const r = recorder()
    const res = await run(
      `const a = await tools.slow({})
       const b = await tools.fast({})
       return [a.name, b.name]`,
      { slow: r.tool('slow', 80), fast: r.tool('fast', 20) },
    )
    expect(res.ok).toBe(true)
    expect(r.overlapped('slow', 'fast')).toBe(false)
    // fast starts only after slow ended.
    const slowEnd = r.events.find((e) => e.name === 'slow' && e.phase === 'end')!.at
    const fastStart = r.events.find((e) => e.name === 'fast' && e.phase === 'start')!.at
    expect(fastStart).toBeGreaterThanOrEqual(slowEnd)
  })

  it('does not call a tool whose branch is not taken', async () => {
    const r = recorder()
    const res = await run(
      `const flag = false
       if (flag) await tools.slow({})
       return 'done'`,
      { slow: r.tool('slow', 10) },
    )
    expect(res.ok).toBe(true)
    expect(res.result).toBe('done')
    expect(r.events).toHaveLength(0)
  })

  it('assigns trace ids in invocation order, not completion order', async () => {
    const r = recorder()
    const res = await run(
      `await Promise.all([tools.slow({}), tools.fast({})])
       return 1`,
      { slow: r.tool('slow', 100), fast: r.tool('fast', 10) },
    )
    expect(res.ok).toBe(true)
    // Entries append on completion (`fast` first), but `id` is stamped when the
    // call is *queued*, so the UI can sort back into invocation order.
    const byId = [...res.trace].sort((a, b) => a.id - b.id)
    expect(byId.map((t) => t.name)).toEqual(['slow', 'fast'])
    expect(byId.map((t) => t.id)).toEqual([1, 2])
  })

  it('rejects a failed sibling inside the sandbox without killing the batch', async () => {
    const r = recorder()
    const res = await run(
      `const out = await Promise.allSettled([
         tools.boom({}),
         tools.slow({}),
       ])
       return out.map(o => o.status)`,
      {
        slow: r.tool('slow', 20),
        boom: async () => {
          throw new Error('kaboom')
        },
      },
    )
    expect(res.ok).toBe(true)
    expect(res.result).toEqual(['rejected', 'fulfilled'])
    const boomTrace = res.trace.find((t) => t.name === 'boom')!
    expect(boomTrace.ok).toBe(false)
    expect(boomTrace.error).toBe('kaboom')
  })
})
