import { attachScheduleTool, getToolsForSources } from '#/lib/tools'
import { DEFAULT_MODE_ID } from '../catalog'
import type { ModeToolsResolver } from '../types'

/**
 * Main Siora mode: full tool budget from the user's active sources, MCP
 * connectors included.
 *
 * Also carries `manage_schedule` in **chat scope**: Siora is not a schedulable
 * *agent*, so the tool creates generic scheduled prompts (scheduled chats)
 * that run in this same default mode with the user's own sources. Several may
 * coexist. Pro-gated — the tool returns a clear message when there is no
 * subscription.
 */
export const resolveSioraTools: ModeToolsResolver = async ({
  userId,
  threadId,
  sources,
  agentId,
  streamId,
  memoryEnabled,
  modelSlug,
}) => {
  const built = await getToolsForSources(
    sources,
    userId,
    threadId,
    undefined,
    memoryEnabled,
  )
  const withSchedule = attachScheduleTool(built, {
    userId,
    agentId: agentId ?? DEFAULT_MODE_ID,
    streamId: streamId ?? threadId,
    // Chat scope: generic schedules, not an agent-bound one.
    schedulable: false,
    // A scheduled chat inherits this conversation's model.
    modelSlug,
  })
  return {
    tools: withSchedule.tools,
    toolsContext: withSchedule.toolsContext,
    closeSandbox: built.closeSandbox,
    sandboxSession: built.sandboxSession,
  }
}
