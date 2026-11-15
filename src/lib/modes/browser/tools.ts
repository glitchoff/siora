import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Browser: the sandbox, the skill loader, and a search to find the URL.
 *
 * Sealed from MCP (`allowMcp: false`). A connector would let the agent answer
 * from an API instead of from the page, which defeats the point — and the
 * `obscura` skill is the one thing it must load, so the resolved skill set is
 * forwarded rather than dropped.
 */
export const resolveBrowserTools: ModeToolsResolver = async ({
  userId,
  threadId,
  country,
  enabledSkills,
}) => {
  const { tools, toolsContext, closeSandbox, sandboxSession } = await buildToolsFromNames(
    modeConfig.tools,
    {
      userId,
      threadId,
      country,
      enabledSkills,
    },
  )
  return { tools, toolsContext, closeSandbox, sandboxSession }
}
