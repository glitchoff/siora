/**
 * Built-in skill catalog — metadata only, no runtime deps (pure data so the
 * `scripts/seed-skills.mjs` CI job can import it directly via tsx).
 *
 * A skill = a catalog entry (here) + one zip in R2 at
 * `skills/<repo>/<skillId>.zip` (+ a `<skillId>.md` sidecar for
 * instruction-only skills), seeded by `scripts/seed-skills.mjs`.
 *
 * `description` is a trigger phrase: it should read like "use when the user
 * wants …" so `sandbox_search_skill` can match intent, not jargon.
 */

export interface SkillDef {
  /** Lowercase slug used for the R2 key, the sandbox dir and the tool id. */
  skillId: string
  /** Trigger-phrase description matched by the search tool. */
  description: string
  /** Source repo `owner/repo` — where the skill folder is fetched from. */
  repo: string
  /** Enabled by default for brand-new users (row-less). */
  core?: boolean
  /** Pure instructions (no scripts): serve SKILL.md text, skip the container. */
  instructionOnly?: boolean
}

const SKILL_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/

export function isValidSkillId(skillId: string): boolean {
  return SKILL_ID_RE.test(skillId)
}

export const SKILL_CATALOG: SkillDef[] = [
  {
    skillId: 'pdf',
    description:
      'Generate, merge, split, or read PDFs (reportlab, pypdf, pdfplumber). Use when the user wants a PDF, a .pdf, an invoice, or report output as a document.',
    repo: 'anthropics/skills',
    core: true,
  },
  {
    skillId: 'pptx',
    description:
      'Build PowerPoint decks with pptxgenjs. Use when the user wants slides, a deck, a presentation, or .pptx output.',
    repo: 'anthropics/skills',
    core: true,
  },
  {
    skillId: 'docx',
    description:
      'Create Word documents with the docx library. Use when the user wants a .docx, a Word file, a letter, or a formatted report.',
    repo: 'anthropics/skills',
    core: true,
  },
  {
    skillId: 'frontend-design',
    description:
      'Design landing pages and UI, and optimize for conversion. Use for web/UI design work, landing-page critiques, or improving a page.',
    repo: 'anthropics/skills',
    core: true,
  },
  {
    skillId: 'data-visualization',
    description:
      'Chart selection, Python visualization code, and design principles for data analysis. Use when the user wants a chart, graph, or plot.',
    repo: 'anthropics/knowledge-work-plugins',
    core: true,
  },
  {
    skillId: 'caveman',
    description:
      'Compress answers to terse caveman-style prose — fewer tokens, same accuracy. Use when the user asks to be concise, terse, or "caveman".',
    repo: 'JuliusBrussee/caveman',
    instructionOnly: true,
  },
  {
    skillId: 'teach',
    description:
      'Teach a concept with progressive explanations and checks for understanding. Use when the user wants to learn or be taught something.',
    repo: 'mattpocock/skills',
    instructionOnly: true,
  },
  {
    skillId: 'wayfinder',
    description:
      'Plan huge work as a shared map of decision tickets, resolved one at a time. Use for large, multi-session planning efforts.',
    repo: 'mattpocock/skills',
    instructionOnly: true,
  },
  {
    skillId: 'wizard',
    description:
      'Guide the user through a multi-step wizard flow for complex setup or configuration. Use for step-by-step setup flows.',
    repo: 'mattpocock/skills',
    instructionOnly: true,
  },
  {
    skillId: 'writing-for-agents',
    description:
      'Write docs and instructions that agents can follow reliably. Use when producing instructions, specs, or docs meant for an AI to execute.',
    repo: 'mattpocock/skills',
    instructionOnly: true,
  },
  {
    skillId: 'prototype',
    description:
      'Build quick throwaway prototypes to explore an idea before committing. Use for fast experimentation or idea validation.',
    repo: 'mattpocock/skills',
    instructionOnly: true,
  },
  {
    skillId: 'unslop',
    description:
      'Cut AI tells and clichés from any writing. Use when the user wants to de-AI or de-jargon a piece of text.',
    repo: 'cursor/plugins',
    instructionOnly: true,
  },
]

export function getSkill(skillId: string): SkillDef | undefined {
  return SKILL_CATALOG.find((s) => s.skillId === skillId)
}

export function getEnabledDefault(): string[] {
  return SKILL_CATALOG.filter((s) => s.core).map((s) => s.skillId)
}

/** R2 object keys (zip + md sidecar) — stable, content-immutable by discipline. */
export function skillZipKey(s: Pick<SkillDef, 'repo' | 'skillId'>): string {
  return `skills/${s.repo}/${s.skillId}.zip`
}

export function skillMdKey(s: Pick<SkillDef, 'repo' | 'skillId'>): string {
  return `skills/${s.repo}/${s.skillId}.md`
}

export function skillPublicUrl(publicBase: string, s: Pick<SkillDef, 'repo' | 'skillId'>): string {
  return `${publicBase.replace(/\/$/, '')}/${skillZipKey(s)}`
}