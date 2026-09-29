/**
 * Request preparation for POST /api/chat.
 *
 * Parses and validates the body, resolves the model, loads the session and
 * DB history concurrently, and enforces the one access gate: a real
 * better-auth session (401 otherwise — no anonymous chat, no `x-user-id`).
 *
 * Ported from siora-chat `app/api/chat/prepare-request.ts` — tools, agents,
 * skills, portrait, billing and rate limits are out of scope for now.
 */
import { getSession } from '#/lib/auth.ts'
import type { SioraModel } from '#/lib/ai/model.ts'
import { resolveReasoningEffort } from '#/lib/ai/model.ts'
import { resolveLanguageModel, type ResolvedModel } from '#/lib/ai/provider.ts'
import { listMessages, type StoredMessage } from '#/lib/db/messages.ts'
import { getToolsForSources } from '#/lib/tools'
import type { Source } from '#/lib/tools/group-config'

/** How many historical messages to include as context. */
export const RECENT_MESSAGES_LIMIT = 30

export type ParsedChatBody = {
  message?: any
  messages?: any[]
  modelSlug?: string
  threadId?: string | null
  isNew?: boolean
  title?: string
  reasoning?: string
  sources?: Source[]
}

export type PreparedChatRequest = {
  startTime: number
  body: ParsedChatBody
  message: any
  clientMessages: any[] | undefined
  userId: string
  threadId: string | null
  isNew: boolean
  title: string | undefined
  model: SioraModel
  languageModel: ResolvedModel['languageModel']
  reasoning: ReturnType<typeof resolveReasoningEffort>
  previousDbMessagesRaw: StoredMessage[]
  tools: import('ai').ToolSet
  toolsContext: Record<string, any>
  /** Enabled MCP connectors, for the system prompt. */
  mcpConnectors: { id: string; name: string }[]
  /** Close every MCP client opened during this request. */
  closeMcpClients: () => Promise<void>
}

export type PrepareResult =
  | { error: Response }
  | PreparedChatRequest

function jsonError(message: string, status: number, code?: string): Response {
  return Response.json(
    { error: message, ...(code ? { code } : {}) },
    { status, headers: { 'Content-Type': 'application/json' } },
  )
}

/**
 * Validates the body/session/model and loads everything that can be fetched
 * in parallel before generation starts. Returns `{ error: Response }` on any
 * terminal rejection — callers must short-circuit on it.
 */
export async function prepareChatRequest(req: Request): Promise<PrepareResult> {
  const startTime = Date.now()

  let body: ParsedChatBody
  try {
    body = (await req.json()) as ParsedChatBody
  } catch {
    return { error: jsonError('Invalid JSON body', 400) }
  }

  const {
    message,
    messages: clientMessages,
    modelSlug: rawModelSlug,
    threadId,
    isNew,
    title,
    reasoning: reasoningBody,
    sources,
  } = body

  const { model, languageModel } = await resolveLanguageModel(rawModelSlug)
  const reasoning = resolveReasoningEffort(model, reasoningBody)

  // ── Concurrent loading: session + history ─────────────────────────────────
  const [session, previousDbMessagesRaw] = await Promise.all([
    getSession(req.headers),
    // A brand-new thread has no history worth loading; skip the query.
    threadId && !isNew ? listMessages(threadId, { limit: RECENT_MESSAGES_LIMIT }) : [],
  ])

  const userId = session?.user?.id
  if (!userId) {
    console.log('[api/chat] rejected: no session (401)', {
      threadId,
      isNew,
      hasSession: Boolean(session),
    })
    return { error: jsonError('Sign in to chat', 401, 'UNAUTHENTICATED') }
  }

  if (!message && !clientMessages?.length) {
    return { error: jsonError('No message in request', 400) }
  }

  // Tools depend on the user (memory tools) and session, so they're built after
  // the auth check above.
  const { tools, toolsContext } = getToolsForSources(sources ?? [], userId)

  // MCP connectors: lazy-init + per-request cache (serverless). Only a
  // `load_mcp_tool` proxy is advertised; real tools are injected on demand.
  // `buildMcpChatTools` mutates the same `tools` object given to streamText, so
  // a `load_mcp_tool` call in one step exposes the injected `mcp_<name>_<tool>`
  // tools on the next step (AI SDK re-reads the live map when `activeTools` is
  // unset).
  const { buildMcpChatTools } = await import('#/lib/mcp/chat-tools.ts')
  const mcp = await buildMcpChatTools(userId, previousDbMessagesRaw, tools)
  Object.assign(tools, mcp.tools)

  console.log('[api/chat] session ok, history loaded:', {
    userId,
    threadId,
    isNew,
    previousDbMessages: previousDbMessagesRaw.length,
    modelSlug: rawModelSlug,
    mcpConnectors: mcp.connectors.length,
  })

  return {
    startTime,
    body,
    message,
    clientMessages,
    userId,
    threadId: threadId ?? null,
    isNew: Boolean(isNew),
    title,
    model,
    languageModel,
    reasoning,
    previousDbMessagesRaw,
    tools,
    toolsContext,
    mcpConnectors: mcp.connectors,
    closeMcpClients: mcp.closeAll,
  }
}
