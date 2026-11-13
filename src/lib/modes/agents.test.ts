import { describe, expect, it } from 'vitest'
import {
  ACTIVE_MODES,
  DEFAULT_MODE_ID,
  getAllModes,
  getModeConfig,
  getPublicModes,
  getStarterModes,
  STARTER_AGENTS_MAX,
  STARTER_MODE_ORDER,
} from '#/lib/modes/catalog'

/**
 * Roster-wide invariants.
 *
 * These are not tests of one agent; they are the contract every agent has to
 * meet. Adding an agent that forgets its starter prompt, reaches for a tool that
 * does not exist, or ships an unbounded tool surface fails here rather than in
 * production, where an untested agent is worse than no agent (TICKET-079).
 */

const agents = getAllModes()

/** Every tool name the platform actually registers. */
const REGISTERED_TOOLS = new Set([
  // common
  'datetime', 'weather', 'greeting',
  // web
  'web_search', 'retrieve', 'basic_retrieve', 'duckduckgo_search',
  // code
  'grep_search',
  // academic
  'academic_search', 'read_paper_abstract', 'read_arxiv_paper',
  // entertainment
  'movie_tv_search', 'trending_movies', 'trending_tv',
  'search_anime', 'get_anime_details', 'get_seasonal_anime', 'get_top_anime',
  'search_manga', 'get_manga_details', 'get_top_manga',
  // sports
  'get_sports_scoreboard', 'get_sports_news', 'get_sports_teams',
  'get_sports_game_summary', 'get_sports_rankings',
  'get_cricket_scores', 'get_cricket_match_details', 'get_cricket_match_commentary',
  // crypto
  'crypto_price', 'crypto_trending', 'crypto_market_data', 'fear_greed_index', 'crypto_ohlc',
  // chess
  'analyze_chess_position', 'explore_chess_opening', 'get_chess_puzzle',
  'get_chess_tablebase', 'get_chess_games', 'get_chess_player',
  // X reader (built-in, no auth)
  'read_x_profile', 'read_x_post', 'search_x_posts',
  // memory
  'add_memory', 'delete_memory',
  // sandbox
  'sandbox_bash', 'sandbox_task', 'sandbox_create_file', 'sandbox_str_replace',
  'sandbox_view', 'sandbox_present_files', 'sandbox_search_skill', 'sandbox_load_skill',
  'sandbox_setup',
  // code mode — runs a program that calls the tools above
  'code_mode',
  'inspect_schema',
  'list_tools',
])

/** Skill ids the platform seeds. An agent may only bundle these. */
const SEEDED_SKILLS = new Set([
  'pdf', 'pptx', 'docx', 'ppt-visual', 'frontend-design', 'data-visualization',
  'design-taste-frontend', 'animate-text', 'ux-heuristics', 'caveman',
  'writing-for-agents', 'unslop', 'caveman-compress', 'i-have-adhd',
  'antislop-copywriting', 'resume-tailor', 'ai-seo', 'seo-geo', 'teach',
  'wayfinder', 'wizard', 'prototype', 'brainstorming', 'grill-me', 'grilling',
  'grill-with-docs', 'writing-sql', 'deslop', 'latex-paper-en', 'latex-formatting',
  'newspaper-broadsheet', 'news-acquisition', 'x-phoenix-post-scorer',
])

describe('agent roster', () => {
  it('every agent in ACTIVE_MODES resolves to a config', () => {
    const missing = ACTIVE_MODES.filter((id) => !getModeConfig(id))
    expect(missing).toEqual([])
  })

  it('ACTIVE_MODES and the catalogue agree', () => {
    expect(new Set(ACTIVE_MODES)).toEqual(new Set(agents.map((m) => m.id)))
  })

  it('has no duplicate agent ids', () => {
    const ids = agents.map((m) => m.id)
    expect(ids).toHaveLength(new Set(ids).size)
  })

  it('the default mode exists and is the main mode', () => {
    const main = agents.filter((m) => m.main)
    expect(main).toHaveLength(1)
    expect(main[0].id).toBe(DEFAULT_MODE_ID)
  })

  it('agent ids are kebab-case slugs', () => {
    for (const m of agents) expect(m.id).toMatch(/^[a-z][a-z0-9-]*$/)
  })

  it('ships at least eight agents', () => {
    expect(getPublicModes().length).toBeGreaterThanOrEqual(8)
  })
})

describe('agent display data', () => {
  it('every agent has a name, tagline and description', () => {
    for (const m of agents) {
      expect(m.name.length, m.id).toBeGreaterThan(0)
      expect(m.tagline.length, m.id).toBeGreaterThan(0)
      expect(m.description.length, m.id).toBeGreaterThan(40)
    }
  })

  it('taglines stay short enough to render on one line', () => {
    for (const m of agents) expect(m.tagline.length, `${m.id}: ${m.tagline}`).toBeLessThanOrEqual(80)
  })

  it('no tagline or name carries an exclamation mark', () => {
    for (const m of agents) {
      expect(m.tagline).not.toContain('!')
      expect(m.name).not.toContain('!')
    }
  })

  it('every agent has an icon', () => {
    for (const m of agents) expect(m.icon, m.id).toBeDefined()
  })

  it('every public agent has a valid category', () => {
    const valid = new Set([
      'general', 'research', 'code', 'finance', 'sports',
      'creative', 'entertainment', 'productivity',
    ])
    for (const m of getPublicModes()) expect(valid.has(m.category), m.id).toBe(true)
  })
})

describe('agent capability contract', () => {
  it('every agent only names tools the platform registers', () => {
    const unknown: string[] = []
    for (const m of agents) {
      for (const t of m.tools ?? []) if (!REGISTERED_TOOLS.has(t)) unknown.push(`${m.id} -> ${t}`)
    }
    expect(unknown).toEqual([])
  })

  it('every agent has no duplicate tools', () => {
    for (const m of agents) {
      const tools = m.tools ?? []
      expect(new Set(tools).size, m.id).toBe(tools.length)
    }
  })

  it('every non-main agent is sealed from MCP', () => {
    for (const m of agents) {
      if (m.main) continue
      expect(m.allowMcp ?? false, `${m.id} must not inherit the user's connectors`).toBe(false)
    }
  })

  it('every non-main agent declares an explicit tool list', () => {
    for (const m of agents) {
      if (m.main) continue
      expect((m.tools ?? []).length, `${m.id} must declare its tools`).toBeGreaterThan(0)
    }
  })

  it('step budgets are sane when declared', () => {
    for (const m of agents) {
      const max = m.capabilities?.maxSteps
      if (max === undefined) continue
      expect(max, m.id).toBeGreaterThan(0)
      expect(max, m.id).toBeLessThanOrEqual(40)
    }
  })

  it('every agent pins a model that exists in the catalog', async () => {
    const { publicModels } = await import('#/lib/ai/model')
    const known = new Set(publicModels.map((m) => m.value))
    const unknown: string[] = []
    for (const m of agents) {
      if (!m.model) continue
      if (!known.has(m.model)) unknown.push(`${m.id} -> ${m.model}`)
    }
    expect(unknown).toEqual([])
  })

  it('only bundles skills the seeder can install', () => {
    const unknown: string[] = []
    for (const m of agents) {
      for (const s of m.capabilities?.skills ?? []) {
        if (!SEEDED_SKILLS.has(s)) unknown.push(`${m.id} -> ${s}`)
      }
    }
    expect(unknown).toEqual([])
  })

  it('an agent that bundles skills can actually load them', () => {
    for (const m of agents) {
      const skills = m.capabilities?.skills ?? []
      if (skills.length === 0) continue
      expect(m.tools, `${m.id} bundles skills but cannot search them`).toContain(
        'sandbox_search_skill',
      )
      expect(m.tools, `${m.id} bundles skills but cannot load them`).toContain(
        'sandbox_load_skill',
      )
    }
  })

  it('a schedulable agent declares a persona for unattended runs', () => {
    for (const m of agents) {
      if (!m.capabilities?.schedule?.schedulable) continue
      expect(
        m.capabilities.schedule.persona,
        `${m.id} runs unattended and must not use an interactive persona`,
      ).toBeDefined()
    }
  })

  it('an OAuth credential names the catalogue entry it authorises', () => {
    // The OAuth flow needs a provider to redirect to, so `satisfies` is not
    // optional for it — without one there is nothing to authorise against.
    for (const m of agents) {
      for (const c of m.capabilities?.credentials ?? []) {
        if (c.kind !== 'oauth') continue
        expect(c.satisfies, `${m.id}: oauth credential '${c.key}' has no satisfies`).toBeTruthy()
      }
    }
  })

  it('every credential satisfies a catalogue entry that exists', async () => {
    const { getCatalogItem } = await import('#/lib/mcp/catalogue')
    for (const m of agents) {
      for (const c of m.capabilities?.credentials ?? []) {
        if (!c.satisfies) continue
        expect(
          getCatalogItem(c.satisfies),
          `${m.id}: credential '${c.key}' satisfies unknown catalogue id '${c.satisfies}'`,
        ).toBeDefined()
      }
    }
  })

  it('a credential that satisfies a connector is also in the allow-list', () => {
    // Otherwise the user pastes a token, a row is created, and the agent is
    // still not allowed to use it — the token appears to do nothing.
    for (const m of agents) {
      const allow = new Set([
        ...(m.capabilities?.connections ?? []),
        ...(m.capabilities?.connectors ?? []),
      ])
      for (const c of m.capabilities?.credentials ?? []) {
        if (!c.satisfies) continue
        expect(
          allow.has(c.satisfies),
          `${m.id}: credential '${c.key}' satisfies '${c.satisfies}' but the agent cannot reach it`,
        ).toBe(true)
      }
    }
  })
})

describe('first-screen entry points', () => {
  it('every active agent declares a starter prompt', () => {
    const missing = agents.filter((m) => !m.starterPrompt).map((m) => m.id)
    expect(missing).toEqual([])
  })

  it('every starter prompt is a usable prompt, not a label', () => {
    for (const m of getStarterModes()) {
      const prompt = m.starterPrompt ?? ''
      expect(prompt.length, `${m.id} prompt is too short`).toBeGreaterThan(20)
      expect(prompt.toLowerCase(), m.id).not.toBe(m.name.toLowerCase())
    }
  })

  it('every agent offers at least three suggestions', () => {
    for (const m of agents) expect(m.suggestions.length, m.id).toBeGreaterThanOrEqual(3)
  })

  it('suggestions are distinct within an agent', () => {
    for (const m of agents) expect(new Set(m.suggestions).size, m.id).toBe(m.suggestions.length)
  })

  it('never offers an agent that the picker hides', () => {
    const active = new Set(ACTIVE_MODES)
    for (const m of getStarterModes()) expect(active.has(m.id), m.id).toBe(true)
  })

  /**
   * The front door is five names, not the roster.
   *
   * It grew unchecked: every agent that declared a `starterPrompt` appeared on
   * `/c/new`, so adding an agent silently widened the first screen until the row
   * became a wall of text. TICKET-083 asked for five. This pins the cap and the
   * curation order so a new agent cannot land on the front door by accident —
   * it has to be placed in `STARTER_MODE_ORDER` deliberately.
   */
  it('the first screen offers at most five agents', () => {
    expect(getStarterModes().length).toBeLessThanOrEqual(STARTER_AGENTS_MAX)
  })

  it('the first screen is the curated order, in that order', () => {
    const shown = getStarterModes().map((m) => m.id)
    expect(shown).toEqual(STARTER_MODE_ORDER.slice(0, shown.length))
  })

  it('every curated id exists, is active, and opts in', () => {
    const active = new Set(ACTIVE_MODES)
    for (const id of STARTER_MODE_ORDER) {
      const m = getModeConfig(id)
      expect(m, `${id} is in STARTER_MODE_ORDER but not in the catalogue`).toBeDefined()
      expect(active.has(id), `${id} is curated but not active`).toBe(true)
      expect(Boolean(m?.starterPrompt), `${id} is curated but has no starterPrompt`).toBe(true)
    }
  })
})
