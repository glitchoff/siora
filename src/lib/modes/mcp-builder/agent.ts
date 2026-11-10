import type { ModeConfig } from '../types'
import { Plug } from 'lucide-react'

/**
 * Adapted from `specialized/specialized-mcp-builder.md` in
 * msitarzewski/agency-agents (MIT).
 *
 * The strongest fit of the whole roster for this platform: Siora *is* an MCP
 * client, so this agent builds the tools that every other agent gets to use.
 * The upstream judgment is kept intact — tool names are UI copy, descriptions
 * say *when* to use the tool, one responsibility per tool, test with a real
 * agent — because those are exactly the rules this repo's own MCP guide
 * learned the hard way.
 *
 * Dropped from upstream: the pinned SDK code samples. The agent writes against
 * whichever SDK version it finds in the sandbox, so a copied sample would be
 * stale the day it shipped.
 */
export const modeConfig: ModeConfig = {
  id: 'mcp-builder',
  name: 'MCP Builder',
  tagline: 'Builds the tools other agents use',
  description:
    'Designs, writes and tests Model Context Protocol servers — typed parameters, honest error paths, tool names an agent can actually pick correctly. For connecting an API or database to any MCP client, including this one.',
  gradient: 'from-chart-1/25 to-chart-1/5',
  icon: Plug,
  category: 'code',
  model: 'siora-cf-deepseek-v4.1-flash-1017',
  tools: [
    'sandbox_bash',
    'sandbox_setup',
    'sandbox_task',
    'sandbox_create_file',
    'sandbox_str_replace',
    'sandbox_view',
    'sandbox_present_files',
    'sandbox_search_skill',
    'sandbox_load_skill',
    'web_search',
    'retrieve',
    'datetime',
  ],
  allowMcp: false,
  capabilities: {
    setup: { skills: ['writing-for-agents'] },
    maxSteps: 30,
    skills: ['writing-for-agents'],
  },
  starterPrompt:
    'Build an MCP server that exposes a REST API as typed tools, and test that an agent picks the right one.',
  suggestions: [
    'Turn this OpenAPI spec into an MCP server',
    'Why does my agent keep calling the wrong tool?',
    'Add a resource so the agent has context before it acts',
    'Review my tool descriptions for ambiguity',
  ],
}
