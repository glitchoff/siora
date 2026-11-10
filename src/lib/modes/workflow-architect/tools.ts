import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Workflow Architect: `datetime` and nothing else.
 *
 * This is the one agent in the roster that should never search the web. Its
 * input is the user's own description of a system, and reaching outside it
 * invites generic advice instead of a spec for the thing in front of them.
 */
export const resolveWorkflowArchitectTools: ModeToolsResolver = async ({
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
