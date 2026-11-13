/**
 * Source/tool group config.
 *
 * A "source" is an internal grouping of tools, nothing more. There is no user
 * toggle, no picker and no per-thread set: every chat runs with the same tool
 * budget, which is what keeps the tool block (part of the provider cache prefix)
 * byte-stable across turns.
 */
export type Source =
  | 'web'
  | 'code'
  | 'academic'
  | 'entertainment'
  | 'sports'
  | 'sandbox'
  | 'crypto'

export interface SourceConfig {
  label: string
  description: string
  tools: string[]
}

export const commonTools = ['datetime', 'weather']

/**
 * Sources whose tools are **always directly callable** and whose instructions
 * live permanently in the system prompt.
 *
 * The split exists for prompt caching: the tool block and system prompt are the
 * provider cache prefix, so anything that varies per turn busts it. Web,
 * academic and the common tools never vary, so they can live there. Everything
 * else is reachable only inside a `code_mode` program.
 */
export const CORE_SOURCES: Source[] = ['web', 'academic']

/** True when this source's tools go through `code_mode` instead of the model. */
export function sourceIsCodeModeOnly(source: Source): boolean {
  return !CORE_SOURCES.includes(source)
}

/**
 * Every source, in the order the fixed tool set is built.
 *
 * There is no "enabled" subset any more — a chat gets all of them. Kept as a
 * list (rather than derived from `sourceConfig`) so the tool block's order is
 * explicit and cannot drift when a key is added.
 */
export const ENABLED_SOURCES: Source[] = [
  'web',
  'code',
  'academic',
  'entertainment',
  'sports',
  'crypto',
  'sandbox',
]

export const sourceConfig: Record<Source, SourceConfig> = {
  web: {
    label: 'Web',
    description: 'Web search and page retrieval',
    tools: [
      'web_search',
      'retrieve',
      'read_x_profile',
      'read_x_post',
      'search_x_posts',
    ],
  },
  code: {
    label: 'Code',
    description: 'Code search and Git repository access',
    tools: ['grep_search', 'gitmcp'],
  },
  academic: {
    label: 'Academic',
    description: 'Academic paper and research search',
    tools: ['academic_search', 'read_paper_abstract', 'read_arxiv_paper'],
  },
  entertainment: {
    label: 'Entertainment',
    description: 'Movies, TV shows, and anime search',
    tools: [
      'movie_tv_search',
      'trending_movies',
      'trending_tv',
      'search_anime',
      'get_anime_details',
      'get_seasonal_anime',
      'get_top_anime',
      'search_manga',
      'get_manga_details',
      'get_top_manga',
    ],
  },
  sports: {
    label: 'Sports',
    description:
      'Real-time sports scores, game summary, team stats, and cricket scores',
    tools: [
      'get_sports_scoreboard',
      'get_sports_news',
      'get_sports_teams',
      'get_sports_game_summary',
      'get_sports_rankings',
      'get_cricket_scores',
      'get_cricket_match_details',
      'get_cricket_match_commentary',
    ],
  },
  crypto: {
    label: 'Crypto',
    description:
      'Cryptocurrency prices, market data, trends, and predictions',
    tools: [
      'crypto_price',
      'crypto_trending',
      'crypto_market_data',
      'fear_greed_index',
      'crypto_ohlc',
    ],
  },
  sandbox: {
    label: 'Sandbox',
    description:
      'Execute code and run scripts in an isolated Linux environment',
    tools: [
      'sandbox_bash',
      'sandbox_task',
      'sandbox_create_file',
      'sandbox_str_replace',
      'sandbox_view',
      'sandbox_present_files',
      'sandbox_search_skill',
      'sandbox_load_skill',
      'sandbox_setup',
    ],
  },
}

export const allToolNames = [
  ...new Set([
    ...commonTools,
    ...Object.values(sourceConfig).flatMap((c) => c.tools),
  ]),
]

/**
 * Sources a signed-out guest may run.
 *
 * This is a capability rule, not a UI preference, and it lives here so admission
 * (`prepareChatRequest`) and anything else that gates on identity read the same
 * answer. Sandbox is excluded because a session needs a user id and a thread row
 * to attach to — a guest would get tools that throw mid-stream. Everything else
 * is a plain outbound lookup and is safe for a guest.
 */
export const GUEST_SOURCES: Source[] = ['web']

/** Whether `source` may run for a signed-out caller. */
export function sourceAllowsGuest(source: Source): boolean {
  return GUEST_SOURCES.includes(source)
}

export function getActiveToolNames(sources: Source[]): string[] {
  const active = new Set<string>()
  for (const t of commonTools) active.add(t)
  for (const source of sources) {
    const config = sourceConfig[source]
    if (config) for (const t of config.tools) active.add(t)
  }
  return [...active]
}

/** Map a set of granular tool names back to the sources that contain them. */
export function getSourcesForTools(tools: string[]): Source[] {
  const toolSet = new Set(tools)
  return (Object.keys(sourceConfig) as Source[]).filter((s) =>
    sourceConfig[s].tools.some((t) => toolSet.has(t)),
  )
}