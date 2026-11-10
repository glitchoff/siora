import { buildToolsFromNames } from '#/lib/tools'
import { modeConfig } from './agent'
import type { ModeToolsResolver } from '../types'

/**
 * Document Builder: the sandbox, and nothing else.
 *
 * No web search and no MCP. The job is to render a file from data the user
 * already has, so the only external surface is the container it runs in. The
 * skill tools are listed because the generation recipes ship with this agent
 * (`capabilities.skills`).
 */
export const resolveDocumentGeneratorTools: ModeToolsResolver = async ({
  userId,
  threadId,
  country,
}) => {
  const { tools, toolsContext, closeSandbox } = await buildToolsFromNames(modeConfig.tools, {
    userId,
    threadId,
    country,
  })
  return { tools, toolsContext, closeSandbox }
}
