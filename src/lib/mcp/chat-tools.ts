/**
 * MCP tool execution in chat (TICKET-010) — lazy `load_mcp_tool` + injection.
 *
 * The AI SDK (v7) re-reads the live `tools` object on every step when
 * `activeTools` is not passed, so injecting real tools via `Object.assign`
 * makes them callable by the model on the next step. We therefore expose ONE
 * statically-registered proxy, `load_mcp_tool({ id })`, that lazily connects an
 * enabled server, builds its `mcp_<slug>_<tool>` tools via `toolsFromDefinitions`
 * and injects them into the shared map. Eagerly connecting every server at
 * request start would block the first token, so nothing connects until the
 * model asks.
 *
 * MCP Apps: app-backed tools are the real per-tool registrations produced by
 * `toolsFromDefinitions`, which attach `metadata.app` so the SDK surfaces
 * `part.toolMetadata.app` on the tool part — what the React renderer reads.
 * For the wrapper we additionally stamp `__siora_mcp_app` (serverId, resourceUri)
 * onto the result's `structuredContent` so the existing `getMcpAppMeta` /
 * `ToolPartAppWrapper` path can resolve serverId for the proxy routes.
 */
import { createMCPClient, mcpAppClientCapabilities, splitMCPAppTools, type MCPClient } from '@ai-sdk/mcp'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { listUserMcpServers, type McpServerRow } from '#/lib/db/mcp-servers.ts'
import { resolveAuthHeader } from '#/lib/mcp/oauth.ts'
import { createLogger } from '#/lib/logger'

const log = createLogger('mcp', 'chat-tools')

export interface McpChatTools {
  tools: ToolSet
  closeAll: () => Promise<void>
  connectors: { id: string; name: string }[]
}

function toSafeSlug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24) || 'server'
  )
}

/** Detect a `ui://` resource pointer on a tool definition's `_meta`. */
function getToolUiResourceUri(toolDef: unknown): string | null {
  const meta = (toolDef as { _meta?: unknown })?._meta
  if (!meta || typeof meta !== 'object') return null
  const m = meta as Record<string, unknown>
  const candidates = [
    m['ui/resourceUri'],
    m['ui.resourceUri'],
    (m.ui && typeof m.ui === 'object' ? (m.ui as Record<string, unknown>).resourceUri : undefined),
  ]
  for (const value of candidates) {
    if (typeof value === 'string' && value.startsWith('ui://')) return value
  }
  return null
}

/**
 * Stamp MCP App bridge metadata onto a tool result so the transcript wrapper
 * (`getMcpAppMeta` → `McpAppWrapper`) can resolve serverId for the proxy routes.
 */
function withMcpAppBridgeMeta({
  result,
  appMeta,
}: {
  result: unknown
  appMeta: { serverId: string; serverName: string; toolName: string; resourceUri: string }
}): unknown {
  if (!result || typeof result !== 'object') return result
  const resultObj = result as Record<string, unknown>
  const structuredContent =
    resultObj.structuredContent && typeof resultObj.structuredContent === 'object'
      ? { ...(resultObj.structuredContent as Record<string, unknown>) }
      : {}
  structuredContent.__siora_mcp_app = appMeta
  return { ...resultObj, structuredContent }
}

/** Build a lazy per-request MCP client for one server. */
export async function getMcpClient(
  userId: string,
  server: McpServerRow,
  clients: Map<string, MCPClient>,
): Promise<MCPClient> {
  const existing = clients.get(server.id)
  if (existing) return existing
  const auth = server.authType === 'none' ? null : await resolveAuthHeader(userId, server.id)
  const headers: Record<string, string> = {}
  if (auth) headers[auth.headerName] = auth.value
  const client = await createMCPClient({
    transport: {
      type: server.transportType,
      url: server.url,
      // workerd fixes: bound fetch + 'error' redirect is invalid there.
      fetch: globalThis.fetch.bind(globalThis),
      redirect: 'follow',
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    },
    // Advertise MCP Apps support so the server exposes `ui://` resources.
    capabilities: mcpAppClientCapabilities,
  })
  clients.set(server.id, client)
  return client
}

/**
 * Connect a server, split its tools by MCP Apps visibility, and build the
 * namespaced `mcp_<slug>_<tool>` set to inject into the shared tools map.
 */
async function buildServerTools(
  userId: string,
  server: McpServerRow,
  clients: Map<string, MCPClient>,
): Promise<ToolSet> {
  const client = await getMcpClient(userId, server, clients)
  const definitions = await client.listTools()
  const { modelVisible } = splitMCPAppTools(definitions)
  const injected = client.toolsFromDefinitions(modelVisible)
  const slug = toSafeSlug(server.name)

  const disabled = new Set(Array.isArray(server.disabledTools) ? server.disabledTools : [])
  const tools: ToolSet = {}
  const used = new Set<string>()
  for (const [toolName, toolDef] of Object.entries(injected)) {
    if (disabled.has(toolName)) continue
    let name = `mcp_${slug}_${toolName}`
    let counter = 2
    while (used.has(name)) {
      name = `mcp_${slug}_${toolName}_${counter}`
      counter += 1
    }
    used.add(name)

    const resourceUri = getToolUiResourceUri((toolDef as Record<string, unknown>)._meta)
    if (resourceUri) {
      const originalExecute = (toolDef as { execute: Function }).execute
      tools[name] = {
        ...(toolDef as object),
        execute: async (args: unknown) => {
          const result = await originalExecute(args)
          return withMcpAppBridgeMeta({
            result,
            appMeta: { serverId: server.id, serverName: server.name, toolName, resourceUri },
          })
        },
      } as never
    } else {
      tools[name] = toolDef as never
    }
  }
  return tools
}

/**
 * Scan the last `window` messages for prior `load_mcp_tool` invocations and
 * return the unique connector ids. Auto-reinjects those connectors' tools at
 * request start so the model can keep calling their `mcp_<name>_<tool>` tools
 * directly across serverless requests, without a fresh `load_mcp_tool` each turn.
 */
export function extractLoadedMcpIds(messages: unknown[], window = 5): string[] {
  const ids = new Set<string>()
  for (const msg of messages.slice(-window)) {
    const parts = Array.isArray((msg as { parts?: unknown[] })?.parts) ? (msg as { parts: unknown[] }).parts : []
    for (const part of parts) {
      const p = part as { type?: string; toolName?: string; input?: { id?: string } }
      const isLoadCall = p?.type === 'tool-load_mcp_tool' || p?.toolName === 'load_mcp_tool'
      if (isLoadCall && typeof p?.input?.id === 'string') ids.add(p.input.id)
    }
  }
  return [...ids]
}

/**
 * Build the MCP chat surface: a `load_mcp_tool` proxy plus auto-reinjected
 * tools for connectors loaded in the last few messages.
 */
export async function buildMcpChatTools(
  userId: string,
  previousMessages: unknown[] = [],
  tools: ToolSet = {},
): Promise<McpChatTools> {
  const servers = (await listUserMcpServers(userId)).filter((s) => s.isEnabled)
  const byId = new Map(servers.map((s) => [s.id, s]))
  const clients = new Map<string, MCPClient>()

  const loadOne = async (server: McpServerRow): Promise<string[]> => {
    try {
      const serverTools = await buildServerTools(userId, server, clients)
      const names = Object.keys(serverTools)
      Object.assign(tools, serverTools)
      return names
    } catch (error) {
      log.error('mcp load failed', server.id, server.name, error)
      return []
    }
  }

  tools.load_mcp_tool = tool({
    description:
      'Load the tools of an MCP connector (app) by its id. Returns the now-available tool names. Once loaded, you can call them directly (they are registered as `mcp_<name>_<tool>`).',
    inputSchema: z.object({
      id: z.string().describe('The MCP connector/app id to load'),
    }),
    execute: async ({ id }) => {
      const server = byId.get(id)
      if (!server) return `Unknown MCP connector id: ${id}`
      const names = await loadOne(server)
      return {
        id: server.id,
        name: server.name,
        loaded: names.length,
        available_tools: names.map((n) => `- ${n}`).join('\n'),
      }
    },
  })

  // Auto-reinject connectors that were loaded in the last few messages so the
  // model can keep calling their tools directly across serverless requests.
  const previouslyLoadedIds = extractLoadedMcpIds(previousMessages)
  for (const id of previouslyLoadedIds) {
    const server = byId.get(id)
    if (!server) continue
    await loadOne(server)
  }

  const closeAll = async () => {
    for (const client of clients.values()) await client.close().catch(() => {})
    clients.clear()
  }

  return { tools, closeAll, connectors: servers.map((s) => ({ id: s.id, name: s.name })) }
}