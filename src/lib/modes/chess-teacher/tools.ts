import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Chess Teacher: its own chess/analysis tools plus web_search fallback.
 * Sealed from MCP apps (allowMcp: false).
 */
export const resolveChessTeacherTools: ModeToolsResolver = async ({ userId, threadId }) => {
  const { tools, toolsContext, closeSandbox } = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
  })
  return { tools, toolsContext, closeSandbox }
}