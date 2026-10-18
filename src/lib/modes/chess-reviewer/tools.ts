import { attachScheduleTool, buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Chess Reviewer: chess analysis/game tools + web_search fallback. Sealed from
 * MCP apps (allowMcp: false). Schedulable — attaches the self-scoped
 * `manage_schedule` tool so it can set up a recurring daily review.
 */
export const resolveChessReviewerTools: ModeToolsResolver = async ({ userId, threadId, agentId, streamId }) => {
  let built = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
  })
  if (modeConfig.capabilities?.schedule?.schedulable) {
    built = attachScheduleTool(built, {
      userId,
      agentId: agentId ?? modeConfig.id,
      streamId: streamId ?? threadId,
    })
  }
  return { tools: built.tools, toolsContext: built.toolsContext, closeSandbox: built.closeSandbox }
}