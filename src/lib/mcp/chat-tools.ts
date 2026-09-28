/**
 * MCP tool execution in chat (TICKET-010).
 *
 * Follows siora-chat: enabled connectors are NOT connected eagerly — that would
 * block the first token. Instead we advertise a single `load_mcp_tool` proxy tool;
 * when the model calls it with a serverId, we connect that server, load its tools
 * and inject them into the shared tools object as `mcp_<slug>_<tool>`, so the model
 * can call them on the following step. Clients are tracked and closed when the
 * request ends.
 */
import { createMCPClient } from '@ai-sdk/mcp'
import { tool, type Tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { listUserMcpServers, type McpServerRow } from '#/lib/db/mcp-servers.ts'
import { resolveAuthHeader } from '#/lib/mcp/oauth.ts'
import { createLogger } from '#/lib/logger'

const log = createLogger('mcp', 'chat-tools')

export type McpClient = Awaited<ReturnType<typeof createMCPClient>>

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export interface McpChatTools {
  /** The tools object to merge into the request (contains load_mcp_tool). */
  tools: ToolSet
  /** Closes every client connected during this request. */
  closeAll: () => Promise<void>
  /** Enabled connectors, for the system prompt. */
  connectors: { id: string; name: string }[]
}

/** Build the MCP chat tools for a user. Clients connect lazily on demand. */
export async function buildMcpChatTools(userId: string): Promise<McpChatTools> {
  const servers = (await listUserMcpServers(userId)).filter(s => s.isEnabled)
  const byId = new Map(servers.map(s => [s.id, s]))
  const clients = new Map<string, McpClient>()
  const injected = new Map<string, string[]>() // serverId -> loaded tool names

  // The shared, mutable tools object. `load_mcp_tool` mutates it to inject
  // namespaced tools for the following step — the AI SDK re-reads the object
  // each step, so the injected tools become callable.
  const tools: ToolSet = {}

  const loadMcpTool: Tool = tool({
    description:
      'Connect a connected MCP app and expose its tools for use. Call this with a serverId from the connectors list, then use the loaded mcp_<app>_<tool> tools in later steps.',
    inputSchema: z.object({
      serverId: z.string().describe('The id of the MCP server/app to load (from the connectors list).'),
    }),
    execute: async ({ serverId }) => {
      const server = byId.get(serverId)
      if (!server) return `Unknown server id: ${serverId}`
      if (injected.has(serverId)) {
        return `Tools already loaded: ${injected.get(serverId)!.join(', ')}`
      }

      try {
        const client = await connectServer(userId, server)
        const serverTools = await client.tools()
        const names = Object.keys(serverTools)
        const prefix = `mcp_${slug(server.name)}`
        for (const [name, t] of Object.entries(serverTools)) {
          tools[`${prefix}_${name}`] = t
        }
        clients.set(serverId, client)
        injected.set(serverId, names)
        log.info('loaded connector', { serverId, tools: names.length })
        return `Loaded ${names.length} tools from ${server.name}: ${names.join(', ')}`
      } catch (error) {
        log.error('failed to load connector', serverId, error)
        return `Failed to load ${server.name}: ${error instanceof Error ? error.message : 'unknown error'}`
      }
    },
  })

  tools.load_mcp_tool = loadMcpTool

  const closeAll = async () => {
    for (const client of clients.values()) {
      await client.close().catch(() => {})
    }
    clients.clear()
  }

  return {
    tools,
    closeAll,
    connectors: servers.map(s => ({ id: s.id, name: s.name })),
  }
}

async function connectServer(userId: string, server: McpServerRow): Promise<McpClient> {
  const auth = server.authType === 'none' ? null : await resolveAuthHeader(userId, server.id)
  const headers: Record<string, string> = {}
  if (auth) headers[auth.headerName] = auth.value

  return createMCPClient({
    transport: {
      type: server.transportType,
      url: server.url,
      // workerd fixes: `fetch` must be bound and `redirect: 'error'` is invalid.
      fetch: globalThis.fetch.bind(globalThis),
      redirect: 'follow',
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    },
  })
}