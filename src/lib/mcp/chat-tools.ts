/**
 * MCP tool execution in chat (TICKET-010) — lazy dispatcher.
 *
 * The AI SDK (v7) freezes the tool list per request, so injecting namespaced
 * `mcp_<app>_<tool>` tools mid-stream (siora-chat's trick on an older SDK) does
 * NOT make them callable. Eager-connecting everything is slow.
 *
 * Instead we expose ONE statically-registered tool, `mcp_call`, that the model
 * uses with `{ serverId, toolName, args }`. We connect that server lazily (cached
 * per request), call the named tool via the SDK's low-level `callTool`, and return
 * the result. Clients are cached and closed when the request ends.
 */
import { createMCPClient } from '@ai-sdk/mcp'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { listUserMcpServers, type McpServerRow } from '#/lib/db/mcp-servers.ts'
import { resolveAuthHeader } from '#/lib/mcp/oauth.ts'
import { createLogger } from '#/lib/logger'

const log = createLogger('mcp', 'chat-tools')

type McpClient = Awaited<ReturnType<typeof createMCPClient>>

export interface McpChatTools {
  tools: ToolSet
  closeAll: () => Promise<void>
  connectors: { id: string; name: string }[]
}

function textOf(result: unknown): string {
  const r = result as { content?: unknown[]; isError?: boolean } | null
  if (Array.isArray(r?.content)) {
    const text = r.content
      .map(p => (p && typeof p === 'object' && 'text' in p ? String((p as { text: unknown }).text) : ''))
      .filter(Boolean)
      .join('\n')
    if (text) return text
  }
  try {
    return JSON.stringify(result)
  } catch {
    return String(result)
  }
}

/** Build the MCP chat surface: one lazy `mcp_call` dispatcher per request. */
export async function buildMcpChatTools(userId: string): Promise<McpChatTools> {
  const servers = (await listUserMcpServers(userId)).filter(s => s.isEnabled)
  const byId = new Map(servers.map(s => [s.id, s]))
  const clients = new Map<string, McpClient>()

  async function getClient(server: McpServerRow): Promise<McpClient> {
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
    })
    clients.set(server.id, client)
    return client
  }

  const tools: ToolSet = {
    mcp_call: tool({
      description:
        'Call a tool on a connected MCP app. Provide the serverId from the connectors list, the tool name on that app, and an arguments object. Returns the app’s result as text.',
      inputSchema: z.object({
        serverId: z.string().describe('The id of the connected MCP app (from the connectors list).'),
        toolName: z.string().describe('The name of the tool to call on that app.'),
        args: z.record(z.string(), z.any()).optional().describe('Arguments to pass to the tool.'),
      }),
      execute: async ({ serverId, toolName, args }) => {
        const server = byId.get(serverId)
        if (!server) return `Unknown server id: ${serverId}`
        if (!toolName) return `No toolName provided for ${server.name}.`
        try {
          const client = await getClient(server)
          // Ensure the tool exists before calling; an unknown/blank name doubles
          // as a discovery request so the model can learn the tool list.
          const available = (await client.listTools()).tools.map(t => t.name)
          if (!available.includes(toolName)) {
            return `${server.name} has no tool "${toolName}". Available tools: ${available.join(', ')}`
          }
          const result = await client.callTool({ name: toolName, arguments: args ?? {} })
          return textOf(result)
        } catch (error) {
          log.error('mcp_call failed', serverId, toolName, error)
          return `Error calling ${server.name}/${toolName}: ${error instanceof Error ? error.message : 'unknown error'}`
        }
      },
    }),
  }

  const closeAll = async () => {
    for (const client of clients.values()) await client.close().catch(() => {})
    clients.clear()
  }

  return { tools, closeAll, connectors: servers.map(s => ({ id: s.id, name: s.name })) }
}