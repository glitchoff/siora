import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Prototype Deployer: the sandbox plus web search.
 *
 * Sealed from MCP on purpose — v1 deploys through `vercel deploy --temporary`,
 * which needs no account, so the agent needs no connectors at all. That also
 * sidesteps the fact that `modeAllowsConnector` is not yet consumed on the chat
 * path (TICKET-077 step 2).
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
