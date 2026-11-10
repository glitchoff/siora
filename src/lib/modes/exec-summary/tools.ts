import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Executive Summary: verification search only.
 *
 * The material is the source of truth, so the tool budget is deliberately
 * small. A summariser with a sandbox and every connector is a summariser that
 * wanders off the document.
 */
export const resolveExecSummaryTools: ModeToolsResolver = async ({ userId, threadId, country }) => {
  const { tools, toolsContext, closeSandbox, sandboxSession } = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
    country,
  })
  return { tools, toolsContext, closeSandbox, sandboxSession }
}
