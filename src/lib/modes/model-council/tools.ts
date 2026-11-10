import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * The council's tool budget belongs to the SYNTHESIZER only.
 *
 * Members run tool-less on purpose: they answer the same question
 * independently, and independence is what makes "they agree" mean anything.
 * Giving each member its own sandbox session or MCP clients would also be N×
 * the setup and N× the billing surface for no gain in answer quality.
 */
export const resolveModelCouncilTools: ModeToolsResolver = async ({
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
