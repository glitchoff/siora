import { type Tool, type ToolSet } from 'ai'
import { getActiveToolNames, commonTools, ENABLED_SOURCES } from '#/lib/tools/group-config'
import type { SkillDef } from '#/lib/skills/catalog'

export { datetimeTool } from './datetime'
export { weatherTool } from './weather'
export { greetingTool } from './shared/greeting'
export { sandboxSetupTool } from './shared/agent-setup'
export { webSearchTool } from './web/web-search'
export { duckduckgoSearchTool } from './web/ddg-search'
export { basicRetrieveTool } from './web/basic-retrieve'
export { retrieveTool } from './web/retrieve'
export { academicSearchTool } from './academic/academic-search'
export { readPaperAbstractTool } from './academic/read-paper'
export { readArxivPaperTool } from './academic/read-arxiv-paper'
export { movieTvSearchTool, trendingMoviesTool, trendingTvTool } from './entertainment/tmdb'
export {
  searchAnimeTool,
  getAnimeDetailsTool,
  getSeasonalAnimeTool,
  getTopAnimeTool,
} from './entertainment/anime'
export { searchMangaTool, getMangaDetailsTool, getTopMangaTool } from './entertainment/manga'
export {
  sportsScoreboardTool,
  sportsNewsTool,
  sportsTeamsTool,
  sportsGameSummaryTool,
  sportsRankingsTool,
} from './sports/espn'
export {
  getCricketScoresTool,
  getCricketMatchDetailsTool,
  getCricketMatchCommentaryTool,
} from './sports/cricbuzz'
export { cryptoPriceTool } from './crypto/crypto-price'
export { cryptoTrendingTool } from './crypto/crypto-trending'
export { cryptoMarketDataTool } from './crypto/crypto-market-data'
export { fearGreedIndexTool } from './crypto/fear-greed-index'
export { cryptoOHLCTool } from './crypto/crypto-ohlc'
export { analyzeChessPositionTool } from './chess/chessdb'
export { exploreChessOpeningTool } from './chess/opening-explorer'
export { getChessPuzzleTool } from './chess/puzzles'
export { getChessTablebaseTool } from './chess/tablebase'
export { getChessGamesTool } from './chess/games'
export { getChessPlayerTool } from './chess/player'
export { addMemoryTool, editMemoryTool, deleteMemoryTool } from './memory/portrait-tools'
export { manageScheduleTool } from './schedules/manage-schedule'
export {
  sandboxBashTool,
  sandboxTaskTool,
  sandboxCreateFileTool,
  sandboxStrReplaceTool,
  sandboxViewTool,
  sandboxPresentFilesTool,
  sandboxSearchSkillTool,
  sandboxLoadSkillTool,
} from './shared/code-tools'

import { webSearchTool } from './web/web-search'
import { retrieveTool } from './web/retrieve'
import { basicRetrieveTool } from './web/basic-retrieve'
import { duckduckgoSearchTool } from './web/ddg-search'
import { datetimeTool } from './datetime'
import { weatherTool } from './weather'
import { greetingTool } from './shared/greeting'
import { manageScheduleTool } from './schedules/manage-schedule'
import { sandboxSetupTool } from './shared/agent-setup'
import { academicSearchTool } from './academic/academic-search'
import { readPaperAbstractTool } from './academic/read-paper'
import { readArxivPaperTool } from './academic/read-arxiv-paper'
import { grepSearchTool } from './code-search/grep-search'
import { movieTvSearchTool, trendingMoviesTool, trendingTvTool } from './entertainment/tmdb'
import { searchAnimeTool, getAnimeDetailsTool, getSeasonalAnimeTool, getTopAnimeTool } from './entertainment/anime'
import { searchMangaTool, getMangaDetailsTool, getTopMangaTool } from './entertainment/manga'
import { sportsScoreboardTool, sportsNewsTool, sportsTeamsTool, sportsGameSummaryTool, sportsRankingsTool } from './sports/espn'
import { getCricketScoresTool, getCricketMatchDetailsTool, getCricketMatchCommentaryTool } from './sports/cricbuzz'
import { cryptoPriceTool } from './crypto/crypto-price'
import { cryptoTrendingTool } from './crypto/crypto-trending'
import { cryptoMarketDataTool } from './crypto/crypto-market-data'
import { fearGreedIndexTool } from './crypto/fear-greed-index'
import { cryptoOHLCTool } from './crypto/crypto-ohlc'
import { addMemoryTool, editMemoryTool, deleteMemoryTool } from './memory/portrait-tools'
import { analyzeChessPositionTool } from './chess/chessdb'
import { exploreChessOpeningTool } from './chess/opening-explorer'
import { getChessPuzzleTool } from './chess/puzzles'
import { getChessTablebaseTool } from './chess/tablebase'
import { getChessGamesTool } from './chess/games'
import { getChessPlayerTool } from './chess/player'
import {
  readXPostTool,
  readXProfileTool,
  searchXPostsTool,
} from './x-reader'
import {
  sandboxBashTool,
  sandboxTaskTool,
  sandboxCreateFileTool,
  sandboxStrReplaceTool,
  sandboxViewTool,
  sandboxPresentFilesTool,
  sandboxSearchSkillTool,
  sandboxLoadSkillTool,
} from './shared/code-tools'
import { NOTES_TOOLS } from './notes/notes-tools'

/**
 * Tool name → tool object. All ported tools live here; the chat budget pulls
 * its subset via `getActiveToolNames`.
 */
export const TOOL_REGISTRY: Record<string, Tool> = {
  // common
  datetime: datetimeTool,
  weather: weatherTool,
  greeting: greetingTool,
  // web
  web_search: webSearchTool,
  retrieve: retrieveTool,
  basic_retrieve: basicRetrieveTool,
  duckduckgo_search: duckduckgoSearchTool,
  // code
  grep_search: grepSearchTool,
  // academic
  academic_search: academicSearchTool,
  read_paper_abstract: readPaperAbstractTool,
  read_arxiv_paper: readArxivPaperTool,
  // entertainment
  movie_tv_search: movieTvSearchTool,
  trending_movies: trendingMoviesTool,
  trending_tv: trendingTvTool,
  search_anime: searchAnimeTool,
  get_anime_details: getAnimeDetailsTool,
  get_seasonal_anime: getSeasonalAnimeTool,
  get_top_anime: getTopAnimeTool,
  search_manga: searchMangaTool,
  get_manga_details: getMangaDetailsTool,
  get_top_manga: getTopMangaTool,
  // sports
  get_sports_scoreboard: sportsScoreboardTool,
  get_sports_news: sportsNewsTool,
  get_sports_teams: sportsTeamsTool,
  get_sports_game_summary: sportsGameSummaryTool,
  get_sports_rankings: sportsRankingsTool,
  get_cricket_scores: getCricketScoresTool,
  get_cricket_match_details: getCricketMatchDetailsTool,
  get_cricket_match_commentary: getCricketMatchCommentaryTool,
  // crypto
  crypto_price: cryptoPriceTool,
  crypto_trending: cryptoTrendingTool,
  crypto_market_data: cryptoMarketDataTool,
  fear_greed_index: fearGreedIndexTool,
  crypto_ohlc: cryptoOHLCTool,
  // chess
  analyze_chess_position: analyzeChessPositionTool,
  explore_chess_opening: exploreChessOpeningTool,
  get_chess_puzzle: getChessPuzzleTool,
  get_chess_tablebase: getChessTablebaseTool,
  get_chess_games: getChessGamesTool,
  get_chess_player: getChessPlayerTool,
  // X reader — public posts, no auth. See lib/tools/x-reader.ts for why this is
  // a built-in tool rather than an MCP connector.
  read_x_profile: readXProfileTool,
  read_x_post: readXPostTool,
  search_x_posts: searchXPostsTool,
  // memory (authed users only)
  add_memory: addMemoryTool,
  edit_memory: editMemoryTool,
  delete_memory: deleteMemoryTool,
  // sandbox (authed users only)
  sandbox_bash: sandboxBashTool,
  sandbox_task: sandboxTaskTool,
  sandbox_create_file: sandboxCreateFileTool,
  sandbox_str_replace: sandboxStrReplaceTool,
  sandbox_view: sandboxViewTool,
  sandbox_present_files: sandboxPresentFilesTool,
  sandbox_search_skill: sandboxSearchSkillTool,
  sandbox_load_skill: sandboxLoadSkillTool,
  sandbox_setup: sandboxSetupTool,
  // notes — the document library (TICKET-116/117)
  ...NOTES_TOOLS,
}

export interface BuiltTools {
  tools: ToolSet
  /** Per-tool context (v7 toolsContext) — currently only memory tools need it. */
  toolsContext: Record<string, any>
  /** Close the sandbox session if one was opened this request. */
  closeSandbox: () => Promise<void>
  /**
   * The sandbox session, when one was opened. Exposed so per-agent setup can
   * run *before* the model's first tool call instead of relying on the model to
   * remember to ask for it.
   */
  sandboxSession?: import('#/lib/sandbox/session').SandboxSession
}

/** Features recorded per tool call — web_search & retrieve are always paired. */
const FEATURE_BY_TOOL: Record<string, string> = {
  web_search: 'web_search',
  retrieve: 'retrieve',
}

/**
 * Wrap an execute so the feature use is recorded for an authenticated user.
 * Tracking only — never blocks or throws.
 */
function withFeatureTracking(
  tool: Tool,
  userId: string,
  feature: string,
): Tool {
  const originalExecute = tool.execute
  if (!originalExecute) return tool
  return {
    ...tool,
    execute: async (args: any, options: any) => {
      void import('#/lib/services/feature-usage').then(({ recordFeatureUse }) =>
        recordFeatureUse(userId, feature),
      )
      return originalExecute(args, options)
    },
  }
}

/**
 * Build the tool set + context for a chat.
 *
 * There is no source argument: every chat runs the same budget (all of
 * `ENABLED_SOURCES` plus `commonTools`), which is what makes the tool block
 * cache-stable. A mode with fixed tools calls `buildToolsFromNames` instead.
 * Memory tools (and their userId context) are added for authenticated users.
 */
export async function getChatTools(
  userId?: string,
  threadId?: string | null,
  enabledSkills?: SkillDef[],
  memoryEnabled?: boolean,
  /** ISO-3166 alpha-2 from the edge; `web_search`'s regional default. */
  country?: string,
): Promise<BuiltTools> {
  return buildTools(getActiveToolNames(ENABLED_SOURCES), {
    userId,
    threadId,
    enabledSkills,
    memoryEnabled,
    country,
  })
}

/**
 * Build tools from an explicit name list (used by mode/agent resolvers). Always
 * includes memory tools for authenticated users; sets up a sandbox session when
 * the list names a sandbox tool.
 */
export async function buildToolsFromNames(
  names: string[],
  opts: {
    userId?: string
    threadId?: string | null
    enabledSkills?: SkillDef[]
    memoryEnabled?: boolean
    country?: string
  } = {},
): Promise<BuiltTools> {
  const { userId, threadId, enabledSkills, memoryEnabled, country } = opts
  return buildTools(names, { userId, threadId, enabledSkills, memoryEnabled, country })
}

/**
 * Attach the `manage_schedule` tool to a built tool set for a schedulable agent.
 * Self-scoped to `agentId`; approval-gated writes need a `streamId` (the thread
 * id). Call from a schedulable mode's resolver after `buildToolsFromNames`.
 */
export function attachScheduleTool(
  built: BuiltTools,
  ctx: {
    userId?: string
    agentId: string
    streamId?: string | null
    /**
     * True for a schedulable agent (agent-scoped schedules). False/omitted
     * means chat scope — generic scheduled prompts in the default mode.
     */
    schedulable?: boolean
    /**
     * The model the creating conversation resolved to. A schedule made from a
     * chat inherits it, so the run uses the same model the user was talking to.
     */
    modelSlug?: string
  },
): BuiltTools {
  const { userId, agentId, streamId, schedulable = false, modelSlug } = ctx
  built.tools.manage_schedule = manageScheduleTool
  built.toolsContext.manage_schedule = {
    userId: userId ?? null,
    agentId,
    streamId: streamId ?? null,
    schedulable,
    modelSlug: modelSlug ?? null,
  }
  return built
}

async function buildTools(
  names: string[],
  opts: {
    userId?: string
    threadId?: string | null
    enabledSkills?: SkillDef[]
    /** `false` omits the memory tools entirely (user turned memory off). */
    memoryEnabled?: boolean
    /** ISO-3166 alpha-2 for regional search results. */
    country?: string
  },
): Promise<BuiltTools> {
  const { userId, threadId, enabledSkills, memoryEnabled = true, country } = opts
  const tools: ToolSet = {}
  const toolsContext: Record<string, unknown> = {}
  for (const name of [...commonTools, ...names]) {
    const t = TOOL_REGISTRY[name]
    if (!t) continue
    // Record per-day feature usage for authenticated users (tracking only).
    const feature = userId ? FEATURE_BY_TOOL[name] : undefined
    if (feature && userId) tools[name] = withFeatureTracking(t, userId, feature)
    else tools[name] = t
  }
  // Regional search default. Without this the tool falls back to a hardcoded
  // 'US', so a user in India gets US-ranked results.
  if (tools.web_search) toolsContext.web_search = { country }
  if (userId && memoryEnabled) {
    tools.add_memory = TOOL_REGISTRY.add_memory
    tools.edit_memory = TOOL_REGISTRY.edit_memory
    tools.delete_memory = TOOL_REGISTRY.delete_memory
    toolsContext.add_memory = { userId }
    toolsContext.edit_memory = { userId }
    toolsContext.delete_memory = { userId }
  }
  // Notes — user-scoped document library. Always attached for an authenticated
  // user: the tool block is part of the cache prefix, so a conditional attach
  // would bust it. Guests get nothing (there is no library to write to).
  if (userId) {
    const { NOTES_TOOLS } = await import('#/lib/tools/notes/notes-tools')
    for (const [name, t] of Object.entries(NOTES_TOOLS)) {
      tools[name] = t
      toolsContext[name] = { userId }
    }
  }
  // Sandbox session: only when the user is authenticated and a thread exists.
  // One session object is shared by all the sandbox tools (mirrors siora-chat).
  // DO-RPC has nothing to close.
  //
  // Keyed off the tool list, not a source: a fixed-tool agent names `sandbox_*`
  // directly, and keying off a source left every agent tool with no session —
  // the first call threw "No sandbox session in context", which killed the
  // stream with a canceled socket rather than a visible error.
  //
  // A guest has no session to attach, so the tools would be callable with no
  // `toolsContext` — the same mid-stream throw. Drop them rather than offer a
  // tool that cannot run.
  const wantsSandbox = names.some((n) => n.startsWith('sandbox_'))
  const hasSandbox = wantsSandbox && Boolean(userId && threadId)
  if (wantsSandbox && !hasSandbox) {
    for (const name of Object.keys(tools)) {
      if (name.startsWith('sandbox_')) delete tools[name]
    }
  }
  let closeSandbox: () => Promise<void> = async () => {}
  let sandboxSessionRef: import('#/lib/sandbox/session').SandboxSession | undefined
  if (wantsSandbox && userId && threadId) {
    const { SandboxSession } = await import('#/lib/sandbox/session')
    const session = new SandboxSession(userId, threadId)
    sandboxSessionRef = session
    const ctx = { sandboxSession: session, userId, threadId, enabledSkills }
    for (const name of Object.keys(tools)) {
      if (name.startsWith('sandbox_')) toolsContext[name] = ctx
    }
    closeSandbox = session.close.bind(session)
  }
  return { tools, toolsContext, closeSandbox, sandboxSession: sandboxSessionRef }
}