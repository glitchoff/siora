import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Pricing Analyst: web only.
 *
 * It reasons over numbers the user supplies and public rate cards. No sandbox —
 * a spreadsheet is better computed by the model and shown as arithmetic, and a
 * container adds cost to a task that does not need one.
 */
export const resolvePricingAnalystTools: ModeToolsResolver = async ({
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
