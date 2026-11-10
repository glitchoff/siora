import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Trend Researcher: web + academic, no sandbox, no MCP.
 *
 * It reads and reasons. A container or a connector would not improve a market
 * reading and would widen both the cost and the surface.
 */
export const resolveTrendResearcherTools: ModeToolsResolver = async ({
  userId,
  threadId,
  country,
}) => {
  const { tools, toolsContext, closeSandbox, sandboxSession } = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
    country,
  })
  return { tools, toolsContext, closeSandbox, sandboxSession }
}
