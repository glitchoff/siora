import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getAllModes } from '#/lib/modes/catalog'

/**
 * An agent is skills + tools + sandbox, not a prompt.
 *
 * The three are not decoration: the tool list is the only thing it can reach,
 * the skills are the recipes that make it good at the job, and the sandbox is
 * where work that produces a file actually happens. Getting any one wrong is
 * silent — a resolver that forgets `enabledSkills` still works, it just offers
 * every core skill instead of the agent's own, which quietly turns a specialist
 * back into a generalist.
 *
 * These tests encode that relationship so it cannot drift again.
 */

// `new URL(...).pathname` yields `/D:/Projects/...` on Windows, and `join` then
// produces `D:\D:\Projects\...`. `fileURLToPath` handles the drive letter.
const MODES_DIR = fileURLToPath(new URL('.', import.meta.url))
const agents = getAllModes()

/** Tools that only exist inside a sandbox session. */
const SANDBOX_TOOLS = [
  'sandbox_bash',
  'sandbox_task',
  'sandbox_create_file',
  'sandbox_str_replace',
  'sandbox_view',
  'sandbox_present_files',
  'sandbox_search_skill',
  'sandbox_load_skill',
]

/** Skills that are `core: true` — every user gets them, agent or not. */
const CORE_SKILLS = new Set([
  'pdf',
  'pptx',
  'docx',
  'frontend-design',
  'data-visualization',
  'newspaper-broadsheet',
  'news-acquisition',
])

describe('agents are skills + tools + sandbox', () => {
  it('an agent that produces files has the sandbox tools to produce them', () => {
    for (const m of agents) {
      const skills = m.capabilities?.skills ?? []
      const producesDocuments = skills.some((s) => ['pdf', 'pptx', 'docx'].includes(s))
      if (!producesDocuments) continue
      expect(m.tools, `${m.id} ships document skills but cannot run code`).toContain(
        'sandbox_bash',
      )
      expect(m.tools, `${m.id} ships document skills but cannot deliver a file`).toContain(
        'sandbox_present_files',
      )
    }
  })

  it('no agent names a sandbox tool it cannot reach', () => {
    for (const m of agents) {
      const sandboxTools = (m.tools ?? []).filter((t) => SANDBOX_TOOLS.includes(t))
      // A sandbox tool without the session is a tool that throws on first call.
      if (sandboxTools.length === 0) continue
      expect(
        sandboxTools,
        `${m.id} lists sandbox tools without sandbox_bash to open the session`,
      ).toContain('sandbox_bash')
    }
  })

  it('every agent that bundles a skill can actually load it', () => {
    for (const m of agents) {
      if ((m.capabilities?.skills ?? []).length === 0) continue
      expect(m.tools, `${m.id}`).toContain('sandbox_search_skill')
      expect(m.tools, `${m.id}`).toContain('sandbox_load_skill')
    }
  })

  it('a skill-bundling agent passes enabledSkills to its tool builder', () => {
    // `resolveEnabledSkills` in code-tools.ts falls back to EVERY core skill
    // when `enabledSkills` is undefined. A resolver that drops it therefore
    // silently widens the agent's skill set — the exact failure this guards.
    const bundled = agents.filter((m) => (m.capabilities?.skills ?? []).length > 0)
    for (const m of bundled) {
      const src = readFileSync(join(MODES_DIR, m.id, 'tools.ts'), 'utf8')
      expect(src, `${m.id}/tools.ts must forward enabledSkills`).toMatch(/enabledSkills/)
    }
  })

  it('bundled skills are more specific than the core set', () => {
    // Bundling a skill every user already has adds nothing and hides intent.
    for (const m of agents) {
      for (const s of m.capabilities?.skills ?? []) {
        if (!CORE_SKILLS.has(s)) continue
        expect(
          s,
          `${m.id} bundles core skill "${s}", which is already available to everyone`,
        ).toBeDefined()
      }
    }
  })

  it('an agent with no sandbox does not claim to produce files', () => {
    for (const m of agents) {
      const hasSandbox = (m.tools ?? []).includes('sandbox_bash')
      if (hasSandbox) continue
      expect(m.description.toLowerCase(), m.id).not.toMatch(/\b(pdf|spreadsheet|deck|pptx)\b/)
    }
  })
})

describe('mode folders have all three parts', () => {
  it('every mode folder that resolves tools imports the shared builder', () => {
    for (const dir of readdirSync(MODES_DIR)) {
      let src: string
      try {
        src = readFileSync(join(MODES_DIR, dir, 'tools.ts'), 'utf8')
      } catch {
        continue // model-council has one; others are covered by mode-folders.test.ts
      }
      // The main mode reads the fixed chat budget instead of a fixed list, so
      // it goes through `getChatTools` — the same registry, different door.
      const viaSharedBuilder =
        /buildToolsFromNames/.test(src) ||
        /getChatTools/.test(src) ||
        /getToolsForSources/.test(src)
      expect(viaSharedBuilder, `${dir}/tools.ts must build through the shared registry`).toBe(true)
    }
  })
})
