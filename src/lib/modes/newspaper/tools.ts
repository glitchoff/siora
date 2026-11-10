import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * The Daily: web acquisition + weather + the sandbox it lays the page out in.
 *
 * Sealed from MCP apps (`allowMcp: false`) — the pipeline is fixed. The skill
 * tools are included because the layout skill is bundled with this agent (see
 * `capabilities.skills`); without them the model cannot read the templates.
 */
export const resolveNewspaperTools: ModeToolsResolver = async ({
  userId,
  threadId,
  country,
  enabledSkills,
}) => {
  const { tools, toolsContext, closeSandbox, sandboxSession } = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
    country,
    enabledSkills,
  })
  return { tools, toolsContext, closeSandbox, sandboxSession }
}
