import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Prototype Deployer: the sandbox plus web search.
 *
 * Sealed from MCP on purpose — the agent deploys through
 * `wrangler deploy --temporary`, which needs no account and no connector. That
 * also sidesteps the fact that `modeAllowsConnector` is not yet consumed on the
 * chat path (TICKET-077 step 2).
 *
 * `wrangler` and `vercel` are not in the image; they arrive via this agent's
 * `capabilities.setup`, which `prepareChatRequest` runs before the first tool
 * call. Nothing here needs to install them.
 */
export const resolvePrototypeDeployerTools: ModeToolsResolver = async ({
  userId,
  threadId,
  country,
  enabledSkills,
}) => {
  const { tools, toolsContext, closeSandbox, sandboxSession } = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
    country,
    // Keep the resolved set so the bundled skills are the ones on offer.
    enabledSkills,
  })
  return { tools, toolsContext, closeSandbox, sandboxSession }
}
