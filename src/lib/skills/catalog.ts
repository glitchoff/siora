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
  /**
   * Pin the upstream commit (or tag/branch) the seeder clones. Without it the
   * seeder takes the repo's latest default-branch commit, so an upstream
   * refactor that moves or renames a SKILL.md silently breaks seeding and the
   * agent's first turn. Set it to the full SHA that was verified to contain
   * `skillId`. `sourceDir` skills are zipped from this repo and need no ref.
   */
  ref?: string
  /** Grouping shown in the /skills UI. */
  category: 'documents' | 'design' | 'writing' | 'planning' | 'analysis' | 'academic' | 'news'
  /** Enabled by default for brand-new users (row-less). */
  core?: boolean
}

const SKILL_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/

/**
 * Commit every marketing skill below was verified against. The repo is large
 * and edited constantly, so an unpinned clone could move a folder and leave
 * the seeder with no matching SKILL.md.
 */
const MARKETING_SKILLS_REF = '1f837447b20bb6f0e72d87b80ece1c221c362c7d'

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
    skillId: 'humanizer',
    description:
      'Rewrite AI-sounding text so it reads like the writer without changing what it says. Use when editing prose for AI tells: not-X-but-Y contrasts, one-line closers, staged openers, forced triads, dashes everywhere, inflated claims, sales language, stock AI words, bold labels, or filler. Use for emails, essays, blog posts, reports and any text a person will read.',
    repo: 'blader/humanizer',
    ref: 'b48c832f0f809c1b5658edbb838c2521b72f2413',
    category: 'writing',
    core: true,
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
  // ── web ─────────────────────────────────────────────────────────────────
  // TerminalSkills is a broad, consistently structured Apache-2.0 collection
  // whose skills do their work on files and URLs rather than on a local repo,
  // which is what makes them usable from a sandbox.
  {
    skillId: 'web-research',
    description:
      'Research a question across many sources: find them, extract the content, compare what they say, and cite. Use when the user wants a researched answer, a source-backed briefing, or a survey of what is written about a topic.',
    repo: 'TerminalSkills/skills',
    category: 'analysis',
  },
  {
    skillId: 'web-scraper',
    description:
      'Extract structured data from web pages into a table or database. Use when the user wants fields pulled from a page or a set of pages, a comparison scraped from sites, or a dataset built from web listings.',
    repo: 'TerminalSkills/skills',
    category: 'analysis',
  },
  {
    skillId: 'table-extractor',
    description:
      'Extract tables from PDFs and scanned documents with correct rows and columns. Use when the user needs a table out of a PDF, a financial statement read, or tabular data from a report.',
    repo: 'TerminalSkills/skills',
    category: 'documents',
  },
  {
    skillId: 'pdf-ocr',
    description:
      'Read text from a scanned or image-only PDF. Use when a PDF has no selectable text, a document was photographed, or a scan needs to become searchable text.',
    repo: 'TerminalSkills/skills',
    category: 'documents',
  },
  {
    skillId: 'report-generator',
    description:
      'Produce a finished report with charts, tables and visualisations from data or notes. Use when the user wants a business report, a monthly summary, or an analysis written up as a document.',
    repo: 'TerminalSkills/skills',
    category: 'analysis',
  },
  {
    skillId: 'youtube-transcription',
    description:
      'Turn a video or audio file into text. Use when the user wants a transcript, notes or a summary of a video, a podcast, or a recording they uploaded.',
    repo: 'TerminalSkills/skills',
    category: 'analysis',
  },
  {
    skillId: 'meeting-notes',
    description:
      'Turn a transcript or rough notes into decisions, action items and an owner for each. Use when the user uploads a meeting transcript or asks for notes and follow-ups from a call.',
    repo: 'TerminalSkills/skills',
    category: 'writing',
  },
  {
    skillId: 'proposal-writer',
    description:
      'Write a client proposal or quote from a brief: scope, approach, timeline and pricing. Use when the user wants a proposal, an estimate, or a pitch document for a client.',
    repo: 'TerminalSkills/skills',
    category: 'writing',
  },
  {
    skillId: 'content-writer',
    description:
      'Research a topic and write it up as a blog post, article or marketing page. Use when the user wants a piece of content written, a post drafted, or an article produced from a subject.',
    repo: 'TerminalSkills/skills',
    category: 'writing',
  },
  {
    skillId: 'email-drafter',
    description:
      'Draft an email for a business situation with the right tone and structure. Use when the user wants an email written, a reply composed, or a message phrased for a delicate situation.',
    repo: 'TerminalSkills/skills',
    category: 'writing',
  },
  {
    skillId: 'contract-review',
    description:
      'Read a contract or agreement and flag the risky, unusual or missing terms in plain language. Use when the user uploads a contract, NDA, lease or terms and wants to know what they are signing.',
    repo: 'TerminalSkills/skills',
    category: 'analysis',
  },
  {
    skillId: 'schema-markup',
    description:
      'Add, repair and verify schema.org structured data (JSON-LD) so a page earns rich results. Use when the user wants schema markup, FAQ or breadcrumb markup, or their structured data validated.',
    repo: 'TerminalSkills/skills',
    category: 'writing',
  },
  {
    skillId: 'seo-audit',
    description:
      'Audit a live site for technical and on-page SEO problems and rank the fixes by impact. Use when the user asks why a site is not ranking, or wants an SEO review of their pages.',
    repo: 'TerminalSkills/skills',
    category: 'writing',
  },
  {
    skillId: 'prd-writing',
    description:
      'Write a product requirements document: problem, success metrics, scope, user stories with acceptance criteria. Use when the user wants a PRD, a spec for a feature, or a scope written down before building.',
    repo: 'TerminalSkills/skills',
    category: 'planning',
  },
  {
    skillId: 'launch-strategy',
    description:
      'Turn a ship date into a dated launch plan covering positioning, assets, channels and sequencing. Use when the user is launching a product or feature and wants a plan rather than a checklist.',
    repo: 'TerminalSkills/skills',
    category: 'planning',
  },
  // ── marketing ───────────────────────────────────────────────────────────
  // `coreyhaines31/marketingskills` — one skill per folder, all text-and-
  // analysis work that needs no local repo. Pinned: this repo is large and
  // actively edited, and the ids below were verified at that commit.
  {
    skillId: 'copywriting',
    description:
      'Write or rewrite marketing copy for a page: homepage, landing page, pricing page, feature block. Use when the user wants copy written, tightened, or made more persuasive.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'cro',
    description:
      'Improve conversion on a page or form: diagnose why visitors leave and rank the fixes. Use when the user wants a page to convert better or asks why it is not converting.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'content-strategy',
    description:
      'Decide what content to create and in what order, from audience and search demand. Use when the user wants a content plan, a topic list, or to know what to write next.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'launch',
    description:
      'Plan a product or feature launch: positioning, assets, channel sequence and timing. Use when the user is shipping something and wants a launch plan.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'pricing',
    description:
      'Set or revise pricing and packaging. Use when the user wants to price a product, restructure tiers, or reason about what to charge.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'offers',
    description:
      'Design the thing actually being sold: value framing, guarantee, bonuses, risk reversal. Use when the user wants a stronger offer rather than better copy.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'marketing-psychology',
    description:
      'Apply behavioural science and mental models to a marketing decision. Use when the user wants to understand why people buy or how to frame a message.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'product-marketing',
    description:
      'Write the product marketing context document: product, ideal customer, positioning, voice. Use when the user wants positioning defined once so other marketing work stays consistent.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'competitor-profiling',
    description:
      'Profile competitors from their URLs: positioning, pricing, claims, gaps. Use when the user wants a competitor analysis or to know how a rival positions itself.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'analytics',
    description:
      'Set up or audit analytics and measurement. Use when the user wants to know what to track, whether tracking works, or how to measure a funnel.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'ab-testing',
    description:
      'Design an experiment: hypothesis, sample size, success metric, how to read the result. Use when the user wants to run an A/B test or plan a growth experiment.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'cold-email',
    description:
      'Write cold outreach and follow-up sequences that get replies. Use when the user wants cold emails, prospecting messages, or an outreach sequence.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'emails',
    description:
      'Build an email sequence or lifecycle flow. Use when the user wants a welcome series, nurture sequence, or automated email campaign.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'social',
    description:
      'Create social content for a platform, in that platform format and voice. Use when the user wants posts for LinkedIn, X, Instagram or similar.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'copy-editing',
    description:
      'Edit existing marketing copy: tighten, clarify, cut filler. Use when the user has copy and wants it improved rather than rewritten from scratch.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'lead-magnets',
    description:
      'Design a lead magnet worth an email address. Use when the user wants something to give away to capture signups.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'churn-prevention',
    description:
      'Reduce cancellations: save offers, cancellation flows, win-back. Use when the user wants to keep customers who are leaving.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'onboarding',
    description:
      'Improve first-run experience and time-to-value. Use when the user wants new users to reach the point where the product helps them sooner.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'signup',
    description:
      'Optimise the signup or registration flow. Use when the user wants more of the people who arrive to actually create an account.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'paywalls',
    description:
      'Design in-app paywalls, upgrade screens and feature gates. Use when the user wants to convert free users to paid inside the product.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'popups',
    description:
      'Design popups, modals and banners that convert without annoying. Use when the user wants an on-site capture or announcement surface.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'free-tools',
    description:
      'Plan a free tool as a marketing asset. Use when the user wants a lead-generating tool and needs the concept and scope.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'directory-submissions',
    description:
      'Find and submit to the directories worth listing in. Use when the user wants distribution for a new product launch.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'customer-research',
    description:
      'Turn interviews, reviews and support tickets into what customers actually want. Use when the user has raw customer material and needs the patterns.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'marketing-plan',
    description:
      'Write a full marketing plan for a product or company. Use when the user wants one document covering channels, budget and sequence.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'marketing-ideas',
    description:
      'Generate marketing ideas suited to a specific product and audience. Use when the user is stuck on what to try next.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'public-relations',
    description:
      'Plan earned media and journalist outreach. Use when the user wants press coverage rather than ads.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'referrals',
    description:
      'Design a referral or affiliate programme. Use when the user wants existing users to bring new ones.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'revops',
    description:
      'Fix the marketing-to-sales handoff and lead lifecycle. Use when the user leads are getting lost between teams or systems.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'sales-enablement',
    description:
      'Write sales collateral: one-pagers, objection handling, demo scripts. Use when the user wants material that helps someone sell.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'site-architecture',
    description:
      'Plan page hierarchy, navigation and internal linking. Use when the user site has grown messy or is being restructured.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'competitors',
    description:
      'Write comparison and alternative pages that are fair and substantiated. Use when the user wants X vs Y or alternatives-to-X pages.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'co-marketing',
    description:
      'Find and plan joint campaigns with partners. Use when the user wants to reach another company audience.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'community-marketing',
    description:
      'Build and use a community for growth. Use when the user wants to start or leverage a community around their product.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'influencer-marketing',
    description:
      'Plan creator and influencer partnerships. Use when the user wants to work with creators rather than run ads.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'link-building',
    description:
      'Earn links within search engine guidelines. Use when the user wants backlinks without buying them.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'attribution',
    description:
      'Work out which channel actually produced a conversion. Use when the user cannot tell what is working.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'conversion-tracking',
    description:
      'Instrument a funnel so conversions are measured correctly. Use when the user numbers do not add up or events are missing.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'aso',
    description:
      'Optimise an App Store or Play Store listing. Use when the user product is a mobile app and needs more installs.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'events',
    description:
      'Plan an event or webinar as a marketing channel. Use when the user wants to run one and needs the plan.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'image',
    description:
      'Brief or generate images for marketing use. Use when the user needs visuals for a page, post or ad.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'design',
  },
  {
    skillId: 'sms',
    description:
      'Plan SMS or MMS campaigns and flows. Use when the user wants text-message marketing done properly.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'video',
    description:
      'Plan or produce video content for marketing. Use when the user wants video and needs the format and concept.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'ad-creative',
    description:
      'Write and iterate ad creative: headlines, descriptions, primary text. Use when the user is running paid ads.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  {
    skillId: 'ads',
    description:
      'Plan and optimise paid campaigns across Google, Meta, LinkedIn and others. Use when the user is buying traffic.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'marketing-loops',
    description:
      'Design compounding growth loops rather than one-off campaigns. Use when the user wants growth that feeds itself.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'marketing-council',
    description:
      'Argue a marketing decision from several established frameworks and show where they disagree. Use when the user wants a decision stress-tested.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'planning',
  },
  {
    skillId: 'reverse-engineer-marketing',
    description:
      'Work backwards from a competitor visible marketing to what they are actually doing. Use when the user wants to understand a rival strategy.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'analysis',
  },
  {
    skillId: 'programmatic-seo',
    description:
      'Generate SEO pages at scale from templates and data. Use when the user has structured data and wants many pages from it.',
    repo: 'coreyhaines31/marketingskills',
    ref: MARKETING_SKILLS_REF,
    category: 'writing',
  },
  // ── news ────────────────────────────────────────────────────────────────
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