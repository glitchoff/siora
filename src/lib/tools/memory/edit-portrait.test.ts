/**
 * TICKET-105 — memory edits are appends, never rewrites.
 *
 * The old editor filtered paragraphs by substring and re-joined them, so
 * "forget Berlin" deleted every paragraph containing the word, and the whole
 * document shifted under the cache prefix. These tests pin the replacement.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

let stored = ''

vi.mock('#/lib/db/portrait', () => ({
  getPortrait: async () => (stored ? { content: stored, updatedAt: null } : null),
  appendPortraitNote: async (_userId: string, note: string) => {
    const line = note.replace(/\s+/g, ' ').trim()
    stored = stored ? `${stored}\n${line}` : line
    return stored
  },
}))

const { addMemoryNote, editMemoryNote, deleteMemoryNote } = await import(
  './edit-portrait'
)

beforeEach(() => {
  stored = ''
})

describe('addMemoryNote', () => {
  it('appends', async () => {
    await addMemoryNote('u', 'Lives in Berlin.')
    const result = await addMemoryNote('u', 'Works on Siora.')
    expect(result.ok).toBe(true)
    expect(stored).toBe('Lives in Berlin.\nWorks on Siora.')
  })

  it('does not duplicate an exact line', async () => {
    await addMemoryNote('u', 'Lives in Berlin.')
    await addMemoryNote('u', 'Lives in Berlin.')
    expect(stored.split('\n')).toHaveLength(1)
  })

  it('collapses newlines so one write is one entry', async () => {
    await addMemoryNote('u', 'Lives in\nBerlin.\n\nWorks on Siora.')
    expect(stored.split('\n')).toHaveLength(1)
  })
})

describe('editMemoryNote', () => {
  it('records a correction without touching the original', async () => {
    await addMemoryNote('u', 'Lives in Berlin.')
    const result = await editMemoryNote('u', 'Lives in Berlin.', 'Lives in Munich.')
    expect(result.ok).toBe(true)
    expect(stored).toContain('Lives in Berlin.')
    expect(stored).toContain('[correction]')
    expect(stored).toContain('Lives in Munich.')
    // Two lines: the original stays, the correction is appended.
    expect(stored.split('\n')).toHaveLength(2)
  })

  it('refuses text that is not present', async () => {
    await addMemoryNote('u', 'Lives in Berlin.')
    const before = stored
    const result = await editMemoryNote('u', 'Lives in Paris.', 'Lives in Munich.')
    expect(result.ok).toBe(false)
    expect(stored).toBe(before)
  })

  it('refuses ambiguous text', async () => {
    await addMemoryNote('u', 'Uses a Mac at home.')
    await addMemoryNote('u', 'Uses a Mac at work.')
    const before = stored
    const result = await editMemoryNote('u', 'Uses a Mac', 'Uses a PC')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('2 times')
    expect(stored).toBe(before)
  })

  it('is case-sensitive — no silent fuzzy matching', async () => {
    await addMemoryNote('u', 'Lives in Berlin.')
    const result = await editMemoryNote('u', 'lives in berlin', 'x')
    expect(result.ok).toBe(false)
  })
})

describe('deleteMemoryNote', () => {
  it('appends a tombstone instead of removing the line', async () => {
    await addMemoryNote('u', 'Lives in Berlin.')
    await deleteMemoryNote('u', 'Lives in Berlin.')
    expect(stored).toContain('Lives in Berlin.')
    expect(stored).toContain('[removed]')
    expect(stored.split('\n')).toHaveLength(2)
  })
})

describe('append-only invariant', () => {
  it('never shortens the log', async () => {
    await addMemoryNote('u', 'A.')
    let last = stored.length
    const ops = [
      () => addMemoryNote('u', 'B.'),
      () => editMemoryNote('u', 'A.', 'C.'),
      () => deleteMemoryNote('u', 'B.'),
      () => editMemoryNote('u', 'nope', 'x'),
    ]
    for (const op of ops) {
      await op()
      expect(stored.length).toBeGreaterThanOrEqual(last)
      last = stored.length
    }
  })
})
