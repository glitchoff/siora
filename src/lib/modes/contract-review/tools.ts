import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Contract Review: the document plus a narrow web check.
 *
 * No sandbox and no connectors — a contract review that reaches into the user's
 * other services is a privacy problem with no upside.
 */
export const resolveContractReviewTools: ModeToolsResolver = async ({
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
