import { attachScheduleTool, buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Distribute: web search + read, plus the sandbox it keeps the reply log in.
 *
 * Sealed from MCP apps (`allowMcp: false`) — the job is a fixed pipeline
 * (find → judge → draft), and an open connector surface would let the model
 * wander into tools that cannot see X anyway.
 *
 * Schedulable, so it attaches the self-scoped `manage_schedule` tool. A daily
 * run is the intended use: the log makes consecutive runs different, which a
 * chat-only agent cannot do.
 */
export const resolveDistributeTools: ModeToolsResolver = async ({
  userId,
  threadId,
  agentId,
  streamId,
  country,
  enabledSkills,
}) => {
  let built = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
    country,
    enabledSkills,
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
