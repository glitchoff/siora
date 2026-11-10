import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Movie & Show Guide: only its own entertainment/anime/manga tools plus
 * web_search for fallback lookup. Sealed from MCP apps (allowMcp: false).
 */
export const resolveMovieGuideTools: ModeToolsResolver = async ({ userId, threadId, country }) => {
  const { tools, toolsContext, closeSandbox, sandboxSession } = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
    country,
  })
  return { tools, toolsContext, closeSandbox, sandboxSession }
}