/**
 * MCP server persistence.
 *
 * One place that knows how a user owns an MCP server. API routes stay thin:
 * identify the caller, delegate here, shape a response.
 *
 * Every function is scoped by `userId` — a server is only ever reachable through
 * its owner. `catalogId` null means a custom server the user added themselves.
 */
import { and, desc, eq } from 'drizzle-orm'
import { getDb } from '#/db'
import { mcpServers as serversTable } from '#/db/schema.ts'

export type ServerAuthType = 'none' | 'apiKey' | 'oauth'
export type ServerTransportType = 'http' | 'sse'
export type SessionDependence = 'stateless' | 'session-stateful' | 'unknown'

export interface McpServerRow {
  id: string
  catalogId: string | null
  name: string
  transportType: ServerTransportType
  url: string
  authType: ServerAuthType
  isEnabled: boolean
  disabledTools: string[]
  lastTestedAt: Date | null
  lastError: string | null
  negotiatedProtocolVersion: string | null
  sessionDependence: SessionDependence | null
  createdAt: Date
  updatedAt: Date
}

export type ServerCreateInput = {
  catalogId?: string | null
  name: string
  transportType: ServerTransportType
  url: string
  authType: ServerAuthType
}

export type ServerUpdateInput = Partial<{
  name: string
  url: string
  transportType: ServerTransportType
  authType: ServerAuthType
  isEnabled: boolean
  disabledTools: string[]
  lastTestedAt: Date
  lastError: string | null
  negotiatedProtocolVersion: string | null
  sessionDependence: SessionDependence | null
}>

export async function listUserMcpServers(userId: string): Promise<McpServerRow[]> {
  const db = await getDb()
  const rows = await db
    .select()
    .from(serversTable)
    .where(eq(serversTable.userId, userId))
    .orderBy(desc(serversTable.createdAt))
  return rows as McpServerRow[]
}

export async function getUserMcpServerById(
  userId: string,
  id: string,
): Promise<McpServerRow | null> {
  const db = await getDb()
  const [row] = await db
    .select()
    .from(serversTable)
    .where(and(eq(serversTable.id, id), eq(serversTable.userId, userId)))
  return (row as McpServerRow | undefined) ?? null
}

export async function createMcpServer(
  userId: string,
  input: ServerCreateInput,
): Promise<McpServerRow> {
  const db = await getDb()
  const [row] = await db
    .insert(serversTable)
    .values({
      userId,
      catalogId: input.catalogId ?? null,
      name: input.name,
      transportType: input.transportType,
      url: input.url,
      authType: input.authType,
      isEnabled: true,
      disabledTools: [],
    })
    .returning()
  return row as McpServerRow
}

export async function updateMcpServer(
  userId: string,
  id: string,
  values: ServerUpdateInput,
): Promise<McpServerRow | null> {
  const db = await getDb()
  const [row] = await db
    .update(serversTable)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(serversTable.id, id), eq(serversTable.userId, userId)))
    .returning()
  return (row as McpServerRow | undefined) ?? null
}

export async function deleteMcpServer(userId: string, id: string): Promise<boolean> {
  const db = await getDb()
  const [row] = await db
    .delete(serversTable)
    .where(and(eq(serversTable.id, id), eq(serversTable.userId, userId)))
    .returning()
  return row !== undefined
}

/** True when the caller owns a server with the given url (or catalogId). */
export async function serverExists(
  userId: string,
  opts: { catalogId?: string | null; url?: string },
): Promise<boolean> {
  const servers = await listUserMcpServers(userId)
  const normalized = (u: string) => u.replace(/\/+$/, '').toLowerCase()
  return servers.some(
    s =>
      (opts.catalogId != null && s.catalogId === opts.catalogId) ||
      (opts.url != null && normalized(s.url) === normalized(opts.url)),
  )
}