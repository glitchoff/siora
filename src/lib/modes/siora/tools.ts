import { getToolsForSources } from '#/lib/tools'
import type { ModeToolsResolver } from '../types'

/**
 * Main Siora mode: full tool budget from the user's active sources, MCP
 * connectors included.
 */
export const resolveSioraTools: ModeToolsResolver = async ({
  userId,
  threadId,
  sources,
  memoryEnabled,
}) => {
  const { tools, toolsContext, closeSandbox } = await getToolsForSources(
    sources,
    userId,
    threadId,
    undefined,
    memoryEnabled,
  )
  return { tools, toolsContext, closeSandbox }
}