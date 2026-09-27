import { type Tool, type ToolSet } from 'ai'
import { getActiveToolNames, type Source } from '#/lib/tools/group-config'
import { webSearchTool } from './web/web-search'
import { retrieveTool } from './web/retrieve'
import { basicRetrieveTool } from './web/basic-retrieve'
import { duckduckgoSearchTool } from './web/ddg-search'
import { datetimeTool } from './datetime'
import { weatherTool } from './weather'

/**
 * Tool name → tool object. Only tools wired up in this port live here; any
 * source whose tools aren't yet ported simply contributes nothing.
 */
const TOOL_REGISTRY: Record<string, Tool> = {
  web_search: webSearchTool,
  retrieve: retrieveTool,
  basic_retrieve: basicRetrieveTool,
  duckduckgo_search: duckduckgoSearchTool,
  datetime: datetimeTool,
  weather: weatherTool,
}

/**
 * Build the tool set for a set of active sources. `commonTools` are always
 * included (datetime/weather); source tools are gated by the registry so
 * un-ported sources contribute nothing.
 */
export function getToolsForSources(sources: Source[]): ToolSet {
  const names = getActiveToolNames(sources)
  const tools: ToolSet = {}
  for (const name of names) {
    const t = TOOL_REGISTRY[name]
    if (t) tools[name] = t
  }
  return tools
}