import { attachScheduleTool, buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Chess Teacher: its own chess/analysis tools plus web_search fallback.
 * Sealed from MCP apps (allowMcp: false). Schedulable — attaches the
 * self-scoped `manage_schedule` tool.
 */
export const resolveChessTeacherTools: ModeToolsResolver = async ({ userId, threadId, agentId, streamId, country }) => {
  let built = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
    country,
  })
  if (modeConfig.capabilities?.schedule?.schedulable) {
    built = attachScheduleTool(built, {
      userId,
      agentId: agentId ?? modeConfig.id,
      streamId: streamId ?? threadId,
    })
  }
  return {
    tools: built.tools,
    toolsContext: built.toolsContext,
    closeSandbox: built.closeSandbox,
    sandboxSession: built.sandboxSession,
  }
}