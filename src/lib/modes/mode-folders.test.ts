import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Structural tests over the mode folders on disk.
 *
 * The catalogue can be correct while a folder is incomplete — an agent whose
 * `instructions.ts` is missing falls back silently to the generic prompt, and
 * one whose `tools.ts` is missing falls back to the source-based path, which is
 * exactly the "everything on" behaviour these agents exist to avoid. Neither
 * failure throws, so nothing else catches it.
 */
// `new URL(...).pathname` yields `/D:/Projects/...` on Windows, and `join` then
// produces `D:\D:\Projects\...`. `fileURLToPath` handles the drive letter.
const MODES_DIR = fileURLToPath(new URL('.', import.meta.url))

const MODE_DIRS = readdirSync(MODES_DIR).filter((name) => {
  const p = join(MODES_DIR, name)
  return statSync(p).isDirectory()
})

const SOURCED_AGENTS = [
  'document-generator',
  'trend-researcher',
  'exec-summary',
  'mcp-builder',
  'pricing-analyst',
  'contract-review',
  'workflow-architect',
]

describe('mode folders', () => {
  it('every mode folder has an agent.ts', () => {
    for (const dir of MODE_DIRS) {
      const files = readdirSync(join(MODES_DIR, dir))
      expect(files, dir).toContain('agent.ts')
    }
  })

  it('every non-council mode folder has instructions and tools', () => {
    for (const dir of MODE_DIRS) {
      // The council builds its prompt at run time from the members' answers, so
      // a static instructions.ts would fight the synthesizer (see its agent.ts).
      if (dir === 'model-council') continue
      const files = readdirSync(join(MODES_DIR, dir))
      expect(files, `${dir} needs instructions.ts`).toContain('instructions.ts')
      expect(files, `${dir} needs tools.ts`).toContain('tools.ts')
    }
  })
})

describe('sourced agents', () => {
  it('each carries its adaptation provenance', () => {
    for (const id of SOURCED_AGENTS) {
      const src = readFileSync(join(MODES_DIR, id, 'agent.ts'), 'utf8')
      expect(src, `${id} must credit the upstream agent`).toMatch(/msitarzewski\/agency-agents/)
      expect(src, `${id} must record the licence`).toMatch(/MIT/)
    }
  })

  it('each names what was dropped, not only what was kept', () => {
    for (const id of SOURCED_AGENTS) {
      const src = readFileSync(join(MODES_DIR, id, 'agent.ts'), 'utf8')
      expect(src, `${id} must say what was dropped and why`).toMatch(/[Dd]ropped/)
    }
  })

  it('no sourced agent pretends to have tooling it lacks', () => {
    const paidTools = ['SEMrush', 'Ahrefs', 'SimilarWeb', 'CB Insights', 'PitchBook']
    for (const id of SOURCED_AGENTS) {
      const src = readFileSync(join(MODES_DIR, id, 'agent.ts'), 'utf8')
      for (const t of paidTools) {
        // It may mention them only to say it does not have them.
        if (!src.includes(t)) continue
        expect(src, `${id} mentions ${t} outside a "not available" note`).toMatch(
          /no (SEMrush|Ahrefs|SimilarWeb|CB Insights|PitchBook)|do NOT have|does not have|not have/i,
        )
      }
    }
  })
})
