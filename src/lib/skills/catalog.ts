/**
 * Built-in skill catalog — metadata only, no runtime deps (pure data so the
 * `scripts/seed-skills.mjs` CI job can import it directly via tsx).
 *
 * A skill = a catalog entry (here) + one zip in R2 at
 * `skills/<repo>/<skillId>.zip` (+ a `<skillId>.md` sidecar of its SKILL.md),
 * seeded by `scripts/seed-skills.mjs`.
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
  /**
   * Repo-local source, relative to the project root (e.g.
   * `src/skills/newspaper-broadsheet`). When set, the seeder zips this folder
   * instead of cloning `repo` — for skills authored here that ship with an
   * agent and have no upstream. `repo` is still required because it is part of
   * the R2 key, so keep it a stable `owner/name` namespace.
   */
  sourceDir?: string
  /** Grouping shown in the /skills UI. */
  category: 'documents' | 'design' | 'writing' | 'planning' | 'analysis' | 'academic' | 'news'
  /** Enabled by default for brand-new users (row-less). */
  core?: boolean
}

const SKILL_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/

export function isValidSkillId(skillId: string): boolean {
  return SKILL_ID_RE.test(skillId)
}

export const SKILL_CATALOG: SkillDef[] = [
  // ── documents ───────────────────────────────────────────────────────────
  {
    skillId: 'pdf',
    description:
      'Generate, merge, split, or read PDFs (reportlab, pypdf, pdfplumber). Use when the user wants a PDF, an invoice, or report output as a document.',
    repo: 'anthropics/skills',
    category: 'documents',
    core: true,
  },
  {
    skillId: 'pptx',
    description:
      'Build PowerPoint decks with pptxgenjs. Use when the user wants slides, a deck, a presentation, or .pptx output.',
    repo: 'anthropics/skills',
    category: 'documents',
    core: true,
  },
  {
    skillId: 'docx',
    description:
      'Create Word documents with the docx library. Use when the user wants a .docx, a Word file, a letter, or a formatted report.',
    repo: 'anthropics/skills',
    category: 'documents',
    core: true,
  },
  {
    skillId: 'ppt-visual',
    description:
      'Design presentation visuals and slide layouts: visual concepts, graphics suggestions, and design specs for impactful PowerPoint slides. Use when the user wants a deck that looks designed, not templated.',
    repo: 'claude-office-skills/skills',
    category: 'documents',
  },
  // ── design ─────────────────────────────────────────────────────────────
  {
    skillId: 'frontend-design',
    description:
      'Design landing pages and UI, and optimize for conversion. Use for web/UI design work, landing-page critiques, or improving a page.',
    repo: 'anthropics/skills',
    category: 'design',
    core: true,
  },
  {
    skillId: 'data-visualization',
    description:
      'Chart selection, Python visualization code, and design principles for data analysis. Use when the user wants a chart, graph, or plot.',
    repo: 'anthropics/knowledge-work-plugins',
    category: 'design',
    core: true,
  },
  {
    skillId: 'design-taste-frontend',
    description:
      'Anti-slop frontend skill for landing pages, portfolios, and redesigns: read the brief, infer the design direction, and ship interfaces that do not look templated. Use for frontend/UI work, landing pages, or redesigns where the result must avoid generic AI looks.',
    repo: 'leonxlnx/taste-skill',
    category: 'design',
  },
  {
    skillId: 'animate-text',
    description:
      'Curated text-animation catalog with exact specs for headings, labels, counters, and text swaps. Use to pick or translate effects like typewriter, line reveal, stagger, or crossfade into WAAPI, Motion, Framer Motion, GSAP, CSS, Lottie, or Rive.',
    repo: 'pixel-point/animate-text',
    category: 'design',
  },
  {
    skillId: 'ux-heuristics',
    description:
      'Evaluate and improve interface usability with heuristic analysis (Nielsen’s 10, Krug’s laws, severity ratings, dark-pattern recognition, accessibility). Use for usability audits, form/navigation issues, or "is this easy to use" reviews.',
    repo: 'wondelai/skills',
    category: 'design',
  },
  // ── writing ────────────────────────────────────────────────────────────
  {
    skillId: 'caveman',
    description:
      'Compress answers to terse caveman-style prose — fewer tokens, same accuracy. Use when the user asks to be concise, terse, or "caveman".',
    repo: 'JuliusBrussee/caveman',
    category: 'writing',
  },
  {
    skillId: 'writing-for-agents',
    description:
      'Write docs and instructions that agents can follow reliably. Use when producing instructions, specs, or docs meant for an AI to execute.',
    repo: 'mattpocock/skills',
    category: 'writing',
  },
  {
    skillId: 'unslop',
    description:
      'Cut AI tells and clichés from any writing. Use when the user wants to de-AI or de-jargon a piece of text.',
    repo: 'cursor/plugins',
    category: 'writing',
  },
  {
    skillId: 'caveman-compress',
    description:
      'Aggressively compress answers into terse caveman-style prose to cut tokens while keeping meaning. Use when the user wants maximal concision or a "caveman"-style compressed reply.',
    repo: 'juliusbrussee/caveman',
    category: 'writing',
  },
  {
    skillId: 'i-have-adhd',
    description:
      'Shape output for a reader with ADHD: lead with the next action, number multi-step work, restate state across turns, suppress tangents, give specific time estimates, make wins visible. Use when the user wants ADHD-friendly output.',
    repo: 'ayghri/i-have-adhd',
    category: 'writing',
  },
  {
    skillId: 'antislop-copywriting',
    description:
      'Anti-AI-writing copy skill: headlines, tone, CTAs, value propositions, and patterns that make AI prose easy to spot. Use when writing or editing marketing copy, product copy, or landing-page text meant for people to read.',
    repo: 'miqdadbadjuber/anti-slop',
    category: 'writing',
  },
  {
    skillId: 'resume-tailor',
    description:
      'Customize a resume for a specific job posting while keeping it truthful. Use when the user wants to tailor or match their resume to a role.',
    repo: 'paramchoudhary/resumeskills',
    category: 'writing',
  },
  {
    skillId: 'ai-seo',
    description:
      'Optimize content for AI search engines (AI SEO / AEO / GEO / LLMO) so it gets cited by ChatGPT, Perplexity, Claude, Gemini, and AI Overviews. Use when the user wants content to show up in AI answers or llms.txt/agent-readable sites.',
    repo: 'coreyhaines31/marketingskills',
    category: 'writing',
  },
  {
    skillId: 'seo-geo',
    description:
      'SEO & GEO (Generative Engine Optimization) for websites: keyword analysis, schema markup, and optimization for both AI search (ChatGPT, Perplexity, Gemini) and traditional search (Google, Bing). Use when the user wants better search visibility.',
    repo: 'resciencelab/opc-skills',
    category: 'writing',
  },
  {
    skillId: 'x-phoenix-post-scorer',
    description:
      "Score and rewrite posts against X's open-source ranking algorithm (Phoenix, January 2026): the 19 engagement signals, their weights, and which formats the For You feed actually favours. Use when drafting or critiquing a post, a thread, or a reply for reach.",
    repo: 'marcusdavidc/x-open-source-algorithm-skill',
    category: 'writing',
  },
  // ── planning ───────────────────────────────────────────────────────────
  {
    skillId: 'teach',
    description:
      'Teach a concept with progressive explanations and checks for understanding. Use when the user wants to learn or be taught something.',
    repo: 'mattpocock/skills',
    category: 'planning',
  },
  {
    skillId: 'wayfinder',
    description:
      'Plan huge work as a shared map of decision tickets, resolved one at a time. Use for large, multi-session planning efforts.',
    repo: 'mattpocock/skills',
    category: 'planning',
  },
  {
    skillId: 'wizard',
    description:
      'Guide the user through a multi-step wizard flow for complex setup or configuration. Use for step-by-step setup flows.',
    repo: 'mattpocock/skills',
    category: 'planning',
  },
  {
    skillId: 'prototype',
    description:
      'Build quick throwaway prototypes to explore an idea before committing. Use for fast experimentation or idea validation.',
    repo: 'mattpocock/skills',
    category: 'planning',
  },
  {
    skillId: 'brainstorming',
    description:
      'Explores the user’s intent, requirements, and design before implementation. Use before any creative work — creating features, building components, adding functionality, or modifying behavior.',
    repo: 'obra/superpowers',
    category: 'planning',
  },
  {
    skillId: 'grill-me',
    description:
      'A relentless interview to sharpen a plan or design by probing its weak spots. Use when the user wants to stress-test and refine an idea before committing.',
    repo: 'mattpocock/skills',
    category: 'planning',
  },
  {
    skillId: 'grilling',
    description:
      'Grill the user relentlessly about a plan, decision, or idea by mapping it as a design tree of decision rounds. Use when the user wants to stress-test their thinking or says "grill me" / any grill trigger.',
    repo: 'mattpocock/skills',
    category: 'planning',
  },
  {
    skillId: 'grill-with-docs',
    description:
      'A relentless interview to sharpen a plan or design while creating docs (ADRs and glossary) along the way. Use to refine a decision against documentation.',
    repo: 'mattpocock/skills',
    category: 'planning',
  },
  // ── analysis ───────────────────────────────────────────────────────────
  {
    skillId: 'writing-sql',
    description:
      'Write SQL for RDBMS exports/imports — SELECT, INSERT, UPDATE, UPSERT, MERGE, delta, once, bulk — across Snowflake, Postgres, MySQL, SQL Server, Oracle, BigQuery, and Redshift. Use when editing an rdbms.query or troubleshooting SQL errors.',
    repo: 'celigo/ai',
    category: 'analysis',
  },
  {
    skillId: 'deslop',
    description:
      'Remove AI-generated code slop and clean up code style: strip unnecessary or style-inconsistent comments and other AI tells from a branch diff. Use when the user wants to clean up generated code.',
    repo: 'cursor/plugins',
    category: 'analysis',
  },
  // ── academic ───────────────────────────────────────────────────────────
  {
    skillId: 'latex-paper-en',
    description:
      'English LaTeX assistant for existing .tex journal or conference papers: compile repair, venue formatting, bibliography/citation checks, section writing, related work, tables, pseudocode, de-AI polish, and submission readiness. Use when the user asks to fix, proofread, or polish a LaTeX paper.',
    repo: 'bahayonghang/academic-writing-skills',
    category: 'academic',
  },
  {
    skillId: 'latex-formatting',
    description:
      'Set up and manage LaTeX formatting for academic papers: conference templates (ICML, ICLR, NeurIPS, AAAI, ACL), formatting fixes, packages, and venue compliance. Use when the user needs a paper template, LaTeX formatting help, or submission prep.',
    repo: 'lingzhi227/agent-research-skills',
    category: 'academic',
  },
  {
    skillId: 'academic-paper',
    description:
      'Multi-agent academic paper writing pipeline: plan, outline, revision, abstract, lit-review, citation-check, and rebuttal-audit, with LaTeX/DOCX/PDF output. Use when the user wants to write or revise an academic paper or respond to reviewer comments.',
    repo: 'imbad0202/academic-research-skills',
    category: 'academic',
  },
  {
    skillId: 'nature-academic-search',
    description:
      'Search literature across sources, verify or manage citations, and build MeSH strategies or citation-impact audits. Use for evidence-backed literature search and citation management — not for drafting manuscript prose.',
    repo: 'yuan1z0825/nature-skills',
    category: 'academic',
  },
  // ── news ────────────────────────────────────────────────────────────────
  // Authored here, not upstream: these ship with the newspaper agent (see
  // `modes/newspaper/agent.ts` → `capabilities.skills`). `repo` is only the R2
  // namespace; the seeder reads `sourceDir`.
  {
    skillId: 'newspaper-broadsheet',
    description:
      'Lay out a daily newspaper as a single printable HTML broadsheet — masthead, front page, sections, pull quotes, weather strip. Use when the user wants a newspaper, a front page, a morning edition, or news laid out as a page rather than a list.',
    repo: 'siora-ai/skills',
    sourceDir: 'src/skills/newspaper-broadsheet',
    category: 'news',
    core: true,
  },
  {
    skillId: 'news-acquisition',
    description:
      "Find, triage and verify today's news from wire services, primary sources and reputable outlets. Use when the user wants today's news, a news briefing, or stories about a topic or place, or before writing any news article.",
    repo: 'siora-ai/skills',
    sourceDir: 'src/skills/news-acquisition',
    category: 'news',
    core: true,
  },
  // ── browsing ────────────────────────────────────────────────────────────
  // Authored here, ships with the Browser agent (`modes/browser/agent.ts`).
  // Obscura is installed in the sandbox image, so the skill is the CLI
  // reference — the model must not recall flags from training data.
  {
    skillId: 'obscura',
    description:
      'Open a real page in a headless browser: rendered text, a single value from the DOM, screenshots, PDFs, and many URLs at once. Use when the user wants the actual content of a URL, a page\u2019s pricing or table, proof that a site renders, or a screenshot of a site or its mobile layout.',
    repo: 'siora-ai/skills',
    sourceDir: 'src/skills/obscura',
    category: 'analysis',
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