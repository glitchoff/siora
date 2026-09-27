/**
 * Production feature flags (ported from siora-chat).
 */
export const prodConfig = {
  /**
   * Web search engine for the webSearchTool.
   * "parallel" → Parallel API (needs PARALLEL_WEB_TOKEN)
   * "exa"      → Exa AI search (needs EXA_API_TOKEN)
   * "tinyfish" → TinyFish (needs TINYFISH_API_KEY)
   * "duckduckgo" → DuckDuckGo scraping (no key needed)
   * Falls back to duckduckgo when the chosen engine's key is missing.
   */
  WEB_SEARCH_ENGINE: 'tinyfish' as 'tinyfish' | 'parallel' | 'exa' | 'duckduckgo',
} as const