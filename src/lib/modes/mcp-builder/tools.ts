import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * MCP Builder: the sandbox, web for SDK docs, no connectors.
 *
 * Deliberately sealed from MCP (`allowMcp: false`). An agent that builds MCP
 * servers while holding every connector the user has connected is a confusing
 * surface — and the builder never needs the user's connectors to do its job.
 * The step budget is the largest in the roster because a build/test loop takes
 * many turns.
 */
export const resolveMcpBuilderTools: ModeToolsResolver = async ({
  userId,
  threadId,
  country,
  enabledSkills,
}) => {
  const { tools, toolsContext, closeSandbox, sandboxSession } = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
    country,
    // Keep the resolved set (user's + bundled) rather than the core-skill
    // fallback, so `writing-for-agents` is guaranteed and the roster stays narrow.
    enabledSkills,
  })
  return { tools, toolsContext, closeSandbox, sandboxSession }
}
