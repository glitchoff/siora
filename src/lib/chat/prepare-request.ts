/**
 * Request preparation for POST /api/chat.
 *
 * Parses and validates the body, resolves the model, loads the session and
 * DB history concurrently, and applies the guest access gate: a signed-out
 * caller chats as an anonymous user, rate-limited by IP.
 *
 * An anonymous request is deliberately capability-less — see
 * `.memory/guide/anon.md`. No MCP connectors (they are rows owned by a user)
 * and no memory tools (they write to a user). The only thing it cannot do is
 * persist, so the transcript lives entirely in the client.
 *
 * Ported from siora-chat `app/api/chat/prepare-request.ts` — tools, agents,
 * skills, portrait and billing are out of scope for now.
 */
import { getSession } from '#/lib/auth.ts'

/**
 * Internal-only header carrying the userId for a headless scheduled run.
 * Set by the DO's `/start-scheduled` route; `prepareChatRequest` trusts it in
 * lieu of a browser session cookie.
 *
 * Trust boundary (security, 2026-12-11): the header alone is NOT trusted —
 * any internet client can send it. It is honoured only when the request URL
 * host is `chat-generate.internal`, which is how every legitimate synthetic
 * DO request is addressed (`chat-generation.ts` builds them that way) and
 * which no public request can have: public traffic arrives on the real app
 * host. The public `/api/chat` route additionally strips the header before
 * forwarding to the DO. Without both, setting this header impersonated any
 * userId — full account takeover of chat history, tools and billing.
 */
export const INTERNAL_USER_ID_HEADER = 'x-siora-internal-user-id'
export const INTERNAL_HOST = 'chat-generate.internal'

function isInternalRequest(req: Request): boolean {
  try {
    return new URL(req.url).hostname === INTERNAL_HOST
  } catch {
    return false
  }
}
/**
 * ISO-3166 alpha-2 country for this request, forwarded by the edge.
 *
 * `request.cf.country` exists only on the original Worker request; the DO
 * rebuilds a synthetic `Request` from `request.headers`, which drops `cf`
 * entirely. So the country is captured at the edge and carried as a header,
 * same shape as the internal userId.
 */
export const COUNTRY_HEADER = 'x-siora-country'

import type { SioraModel } from '#/lib/ai/model.ts'
import { resolveReasoningEffort, getModelBySlug, DEFAULT_MODEL_SLUG } from '#/lib/ai/model.ts'
import { resolveLanguageModel, type ResolvedModel } from '#/lib/ai/provider.ts'
import { listMessages, type StoredMessage } from '#/lib/db/messages.ts'
import { getThread } from '#/lib/db/threads.ts'
import { getChatTools, attachScheduleTool } from '#/lib/tools'
import {
  modeHasFixedTools,
  modeAllowsMcp,
  modeDefaultModel,
  modeCapabilities,
  modeRequiredConnections,
  modeConnectorAllowList,
  missingRequiredConnections,
  resolveModeSkills,
} from '#/lib/modes/resolve'
import { normaliseCouncilModels } from '#/lib/modes/model-council/synthesis'
import { getMode } from '#/lib/modes/registry'
import { getModeConfig, DEFAULT_MODE_ID } from '#/lib/modes/catalog'
import { provisionAgentSandbox } from '#/lib/sandbox/agent-setup'
import { getEnabledSkillIds, getUserMemory } from '#/lib/db/user-settings.ts'
import { getSkill, type SkillDef } from '#/lib/skills/catalog'
import { checkAnonRateLimit } from '#/lib/services/anon.ts'
import { apiError, API_ERROR_CODES, type ApiErrorCode } from '#/lib/api-errors.ts'
import { canAccess } from '#/lib/ai/pricing.ts'
import { getUserTier } from '#/lib/billing/subscriptions.ts'
import { listUserMcpServers } from '#/lib/db/mcp-servers.ts'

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
  /** Active mode/agent id (see `#/lib/modes/registry`). */
  modeId?: string
  /**
   * Model slugs for a `council` mode. The request's `modelSlug` is the
   * synthesizer; these are the members that answer in parallel. Ignored by
   * every non-council mode.
   */
  councilModels?: string[]
  /**
   * Set by the DO's `/start-scheduled` route only. Switches the agent to its
   * unattended persona — nobody can answer a follow-up question in a
   * scheduled run (TICKET-067).
   */
  isScheduled?: boolean
}

export type PreparedChatRequest = {
  startTime: number
  body: ParsedChatBody
  message: any
  clientMessages: any[] | undefined
  /** Null for an anonymous (guest) request — see `.memory/guide/anon.md`. */
  userId: string | null
  /** True when `userId` is null; the transcript is client-only. */
  isAnon: boolean
  threadId: string | null
  isNew: boolean
  title: string | undefined
  /** Active mode/agent id, if the client sent one. */
  modeId: string | undefined
  model: SioraModel
  languageModel: ResolvedModel['languageModel']
  /**
   * True when the model runs on the user's own provider key. The billing gate
   * must skip reservation entirely — Siora incurs no cost for these tokens.
   */
  byok: boolean
  /**
   * Council members for a `council` mode, already tier-gated and resolved.
   * Empty for every other mode. The request's own `model` is the synthesizer.
   */
  councilMembers: { model: SioraModel; languageModel: ResolvedModel['languageModel'] }[]
  reasoning: ReturnType<typeof resolveReasoningEffort>
  previousDbMessagesRaw: StoredMessage[]
  tools: import('ai').ToolSet
  toolsContext: Record<string, any>
  /** Enabled MCP connectors, for the system prompt. */
  mcpConnectors: { id: string; name: string }[]
  /**
   * The user's portrait for the system prompt. Null for guests, for users with
   * memory disabled, and for users with no portrait yet.
   */
  portrait: string | null
  /** True for a headless scheduled run — renders the unattended persona. */
  isScheduled: boolean
  /** Close every MCP client opened during this request. */
  closeMcpClients: () => Promise<void>
  /** Close the sandbox session opened during this request. */
  closeSandbox: () => Promise<void>
  sandboxSession?: import('#/lib/sandbox/session').SandboxSession
  /** Stream context for MCP elicitation/approval, if the generation has one. */
  elicitContext?: { streamId: string; userId: string | null }
}

export type PrepareResult =
  | { error: Response }
  | PreparedChatRequest

function jsonError(message: string, status: number, code?: ApiErrorCode): Response {
  return apiError(message, status, { code })
}

/** Resolve a mode's fixed tool budget via its resolver. */
async function resolveModeTools(
  modeId: string,
  opts: {
    userId?: string
    threadId?: string | null
    enabledSkills?: SkillDef[]
    memoryEnabled?: boolean
    /** ISO-3166 alpha-2 from the edge — regional default for web_search. */
    country?: string
    /**
     * The model this conversation resolved to. Tools that create work which
     * outlives the turn (e.g. `manage_schedule`) inherit it, so a schedule runs
     * on the same model the user is talking to.
     */
    modelSlug?: string
  },
): Promise<{ tools: import('ai').ToolSet; toolsContext: Record<string, unknown>; closeSandbox: () => Promise<void>; sandboxSession?: import('#/lib/sandbox/session').SandboxSession }> {
  const mode = getMode(modeId)
  if (!mode?.resolveTools) {
    // Shouldn't happen (modeHasFixedTools already implies a resolver), but
    // degrade to the empty tool set rather than throw in the hot path.
    return { tools: {}, toolsContext: {}, closeSandbox: async () => {} }
  }
  return mode.resolveTools({
    userId: opts.userId,
    threadId: opts.threadId ?? null,
    agentId: modeId,
    // The thread id is the elicitation stream id — used to approval-gate
    // schedule writes. No stream (headless/anon) means writes auto-decline.
    streamId: opts.threadId ?? null,
    memoryEnabled: opts.memoryEnabled,
    country: opts.country,
    modelSlug: opts.modelSlug,
    // Skills are part of an agent's definition, not decoration. Dropping this
    // made every fixed-tool agent fall back to every core skill, which quietly
    // turned specialists back into generalists.
    enabledSkills: opts.enabledSkills,
  })
}

/**
 * Validates the body/session/model and loads everything that can be fetched
 * in parallel before generation starts. Returns `{ error: Response }` on any
 * terminal rejection — callers must short-circuit on it.
 */
export async function prepareChatRequest(
  req: Request,
  /**
   * Progress sink for per-agent sandbox provisioning.
   *
   * Setup runs here, before the model's first tool call, so there is no tool
   * part to attach progress to — the model has not called anything yet. The AI
   * SDK's preliminary generator yields do not reliably reach the UI on this
   * path either. So the caller passes a sink and the ChatGeneration DO forwards
   * each phase to the client over the socket (`chat:setup`).
   *
   * Optional: a caller that does not care (a scheduled run with no browser)
   * simply omits it, and setup still happens.
   */
  onSetup?: (phase: {
    phase: 'warming' | 'checking' | 'installing' | 'ready' | 'failed'
    message: string
    agentId?: string
    cached?: boolean
    installed?: string[]
  }) => void,
): Promise<PrepareResult> {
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
    modeId: rawModeId,
    councilModels: rawCouncilModels,
  } = body

  // Client-supplied mode id — must be a string before it is persisted to
  // thread metadata or used to gate tools. Anything else is treated as no mode.
  const modeId = typeof rawModeId === 'string' ? rawModeId : undefined

  // The session decides the mode, so resolve it before the model and gate —
  // a guest must not be charged a model resolution it cannot use.
  // A headless scheduled run has no browser session; it passes the userId via
  // an internal-only header (set by the DO's /start-scheduled route, which is
  // only reachable by internal subrequest — not from the public internet).
  // Honoured ONLY on the internal synthetic host — see INTERNAL_HOST above.
  // A public request carrying this header falls through to the session check.
  const internalUserId = isInternalRequest(req)
    ? req.headers.get(INTERNAL_USER_ID_HEADER)
    : null
  // Country for regional search results. Set by the edge from `request.cf`;
  // absent on a DO subrequest that predates the header, hence optional.
  const requestCountry = req.headers.get(COUNTRY_HEADER)?.trim().toUpperCase() || undefined
  const session = internalUserId ? null : await getSession(req.headers)
  const userId = internalUserId ?? session?.user?.id ?? null
  const isAnon = userId === null

  // Guests are IP-rate-limited; failing open is handled inside the helper.
  //
  // Counted exactly once per request: a guest request never reaches the DO, so
  // `prepareChatRequest` does not run a second time for it (TICKET-094). The DO
  // path is signed-in only.
  if (isAnon) {
    const { allowed, limit, remaining, reset } = await checkAnonRateLimit(req)
    if (!allowed) {
      console.log('[api/chat] rejected: guest rate limit', { remaining, limit, reset })
      return {
        error: apiError(
          `Guest limit reached (${limit} chats per 7 days). Sign in to keep chatting.`,
          429,
          { code: API_ERROR_CODES.ANON_RATE_LIMIT, reset },
        ),
      }
    }
  }

  // Resolve the caller's plan once — needed both for the mode-default model
  // choice and the model-tier gate. A guest is free-tier by definition, so no
  // DB billing lookup for them.
  const planTier = userId ? await getUserTier(userId) : 'free'

  // A mode's default model applies only when the user hasn't picked one — the
  // model selector stays authoritative once a choice is made. "Hasn't picked"
  // is approximated by the slug still being the global default, and the mode's
  // model is only used if the caller can actually access it (chess/movie
  // default to a Pro model; free users must not 403 on entering those modes).
  let effectiveModelSlug = rawModelSlug
  const modeModel = modeDefaultModel(modeId)
  if (modeModel && (rawModelSlug === undefined || rawModelSlug === DEFAULT_MODEL_SLUG)) {
    const candidate = getModelBySlug(modeModel)
    if (candidate && canAccess(candidate.tier, planTier)) effectiveModelSlug = modeModel
  }
  const { model, languageModel, byok } = await resolveLanguageModel(effectiveModelSlug, userId)

  // Model-tier gate: the client's selector is UX only; the server is truth.
  // A BYOK model is exempt — the user's own key pays for it, so a plan tier
  // has nothing to gate.
  if (!byok && !canAccess(model.tier, planTier)) {
    console.log('[api/chat] rejected: model tier', {
      userId,
      modelSlug: model.value,
      tier: model.tier,
      planTier,
    })
    return {
      error: jsonError(
        `${model.label} is Pro-only. Upgrade or pick a free model.`,
        403,
        API_ERROR_CODES.MODEL_TIER,
      ),
    }
  }

  const reasoning = resolveReasoningEffort(model, reasoningBody)

  // Council members: only for a `council` mode, only for signed-in users (a
  // guest has no billing identity to fan out across models), and only models
  // the caller can actually access — the client's picker is UX, the server is
  // truth, exactly as with the single-model tier gate above.
  let councilMembers: PreparedChatRequest['councilMembers'] = []
  if (modeCapabilities(modeId).execution === 'council' && userId) {
    const requested = Array.isArray(rawCouncilModels)
      ? rawCouncilModels.filter((m): m is string => typeof m === 'string')
      : []
    const slugs = normaliseCouncilModels(requested, model.value)
    for (const slug of slugs) {
      const member = getModelBySlug(slug)
      if (!member) continue
      if (!canAccess(member.tier, planTier)) {
        return {
          error: jsonError(
            `${member.label} is Pro-only. Remove it from the council or upgrade.`,
            403,
            API_ERROR_CODES.MODEL_TIER,
          ),
        }
      }
      const resolved = await resolveLanguageModel(slug, userId)
      councilMembers.push({ model: resolved.model, languageModel: resolved.languageModel })
    }
  }

  // History is a DB read owned by a user. A guest's transcript arrives in
  // `clientMessages` instead, so the query is skipped entirely for them.
  //
  // Ownership is checked BEFORE the read: `threadId` comes straight from the
  // request body and `listMessages` filters on thread id alone, so without this
  // a signed-in user who knew someone else's id would have that thread's last
  // 30 messages loaded as context and answered from them. The WS path already
  // guards this (`chat-generation.ts`); the POST path did not (TICKET-093).
  //
  // 404 rather than 403 on purpose: a 403 confirms the id exists, which is
  // itself a disclosure. A new thread genuinely has no row yet, so `isNew`
  // skips the check.
  let previousDbMessagesRaw: StoredMessage[] = []
  if (userId && threadId && !isNew) {
    const thread = await getThread(userId, threadId)
    if (!thread) {
      console.log('[api/chat] rejected: thread not owned by caller', { userId, threadId })
      return { error: jsonError('Thread not found', 404) }
    }
    previousDbMessagesRaw = await listMessages(threadId, { limit: RECENT_MESSAGES_LIMIT })
  }

  // A guest still cannot run the sandbox: a session needs a user id and a
  // thread row, and without one the tools throw mid-stream. `buildTools` drops
  // the sandbox tools when there is no session, so this needs no source list.
  // Everything else is a plain outbound lookup and is safe for a guest.

  if (!message && !clientMessages?.length) {
    return { error: jsonError('No message in request', 400) }
  }

  // Memory tools are user-scoped writes; `getChatTools` omits them when no
  // userId is passed, which is exactly the guest case.
  const enabledSkillIds = userId ? await getEnabledSkillIds(userId) : undefined
  // An agent may bundle skills it depends on (e.g. the newspaper agent's layout
  // skill). Unioned with the user's enabled set, never replacing it — so
  // turning a skill off in settings cannot break an agent that ships with it.
  const skillIds = resolveModeSkills(modeId, enabledSkillIds ?? [])
  const enabledSkills =
    skillIds.length > 0
      ? skillIds
          .map((id) => getSkill(id))
          .filter((s): s is SkillDef => Boolean(s))
      : undefined

  // Portrait injection (TICKET-055). Guests have no portrait; a signed-in user
  // with memory off resolves to `{ enabled: false, portrait: null }`. Failures
  // must not break the chat — memory is personalisation, not a hard dependency.
  // `memoryEnabled === false` also omits the memory tools from the tool set, so
  // the prompt-level guard in rules/tools.ts is backed by real enforcement.
  const memory = userId
    ? await getUserMemory(userId).catch((err) => {
        console.error('[api/chat] portrait read failed:', err)
        return null
      })
    : null
  const portrait = memory?.portrait ?? null
  const memoryEnabled = memory?.enabled ?? true

  // Mode tool budget: a mode with fixed tools (e.g. Chess Teacher) resolves its
  // own sealed tool set; the main Siora mode gets the fixed chat budget. The
  // mode resolver may open a sandbox session, so closeSandbox must be forwarded.
  const fixedTools = modeHasFixedTools(modeId)
  const builtTools = fixedTools
    ? await resolveModeTools(modeId!, {
        userId: userId ?? undefined,
        threadId,
        enabledSkills,
        memoryEnabled,
        country: requestCountry,
        modelSlug: model.value,
      })
    : await getChatTools(
        userId ?? undefined,
        threadId ?? null,
        enabledSkills,
        memoryEnabled,
        requestCountry,
      )

  // `manage_schedule` for the main mode. `resolveSioraTools` attaches it, but
  // that resolver never runs — `modeHasFixedTools('siora')` is false because
  // the mode is source-driven — so the tool was silently absent from main-mode
  // chat while the system prompt's SCHEDULING section described it. Attach it
  // here, with the same context the resolver would have passed: chat scope,
  // not agent-bound; approval-gated writes keyed by the thread id.
  if (!fixedTools && userId) {
    attachScheduleTool(builtTools, {
      userId,
      agentId: modeId ?? DEFAULT_MODE_ID,
      streamId: threadId ?? null,
      // Chat scope: generic schedules, not an agent-bound one.
      schedulable: false,
      // A scheduled chat inherits this conversation's model.
      modelSlug: model.value,
    })
  }

  let { tools, toolsContext, closeSandbox, sandboxSession } = builtTools

  // Per-agent sandbox setup — runs BEFORE the model can call any tool.
  //
  // This is deliberately not left to the model. `sandbox_setup` exists as a
  // tool so progress can stream to the UI, but correctness cannot depend on the
  // model remembering to ask: a missing package would surface as a confusing
  // mid-task error instead of a clear setup failure. Idempotent — the marker in
  // the container makes every later turn in the thread a no-op.
  const agentSetup = getModeConfig(modeId ?? '')?.capabilities?.setup
  if (agentSetup && sandboxSession && userId) {
    try {
      for await (const phase of provisionAgentSandbox(sandboxSession, modeId!, agentSetup, threadId)) {
        // Forwarded to the client over the socket. Without this the user sees
        // a blank turn for the length of an `npm install`, which for the
        // Prototype Deployer is tens of seconds.
        onSetup?.({ ...phase, agentId: modeId! })
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('[api/chat] agent setup failed:', msg)
      // Tell the client why the turn is about to fail, rather than leaving a
      // setup row spinning and then a bare error.
      onSetup?.({ phase: 'failed', message: msg, agentId: modeId! })
      return { error: jsonError(`Sandbox setup failed: ${msg}`, 500) }
    }
  }

  // MCP connectors: lazy-init + per-request cache (serverless). Only a
  // `load_mcp_tool` proxy is advertised; real tools are injected on demand.  // `buildMcpChatTools` mutates the same `tools` object given to streamText, so
  // a `load_mcp_tool` call in one step exposes the injected `mcp_<name>_<tool>`
  // tools on the next step (AI SDK re-reads the live map when `activeTools` is
  // unset). Guests get none — connectors are rows owned by a user.
  let mcpConnectors: { id: string; name: string }[] = []
  let closeMcpClients: () => Promise<void> = async () => {}
  // Modes with a fixed tool budget are sealed from MCP connectors (e.g. Chess
  // Teacher, Movie Guide) — their tool set is the only one they get.
  //
  // A mode that declares `capabilities.connections` is the exception: those are
  // the connectors its job depends on (a sealed agent that reads a timeline is
  // useless without its reader). The schedule path already honoured this via
  // `modeRequiredConnections`; the chat path did not, so a sealed agent got its
  // connector when scheduled and not when chatting — the opposite of useful,
  // since that is where the user tests it first.
  const requiredConnections = modeRequiredConnections(modeId)
  // The allow-list for a sealed agent: required ∪ optional, or undefined for an
  // open mode (which keeps every connector the user has). An empty array means
  // the agent declared neither, so it reaches no connectors at all — the sealed
  // default it had before this existed.
  const connectorAllowList = modeConnectorAllowList(modeId)
  // Undefined = open mode, keep everything. A non-empty list = exactly those.
  // An empty list means the agent declared neither, so it reaches nothing.
  const reachesMcp = connectorAllowList === undefined || connectorAllowList.length > 0
  // Refuse at the door when a required connector is missing. Silent degradation
  // is the worst outcome: the agent still answers, still sounds confident, and
  // its whole premise (reading the timeline) is quietly false. Guests never have
  // connectors, so they hit the same refusal with a sign-in message.
  if (requiredConnections.length > 0) {
    const servers = userId ? await listUserMcpServers(userId) : []
    const connected = new Set(
      servers
        .filter((s) => s.isEnabled && s.catalogId != null)
        .map((s) => s.catalogId as string),
    )
    const { missing } = missingRequiredConnections(modeId, connected)
    if (missing.length > 0) {
      const names = missing.join(', ')
      // Connected but disabled is the user's own toggle, not a missing setup
      // step. Telling them to "connect" a server they already added sends them
      // round the same loop.
      const off = new Set(
        servers.filter((s) => !s.isEnabled && s.catalogId != null).map((s) => s.catalogId as string),
      )
      const allOff = missing.every((id) => off.has(id))
      return {
        error: jsonError(
          isAnon
            ? `This agent needs the ${names} connection. Sign in to connect it.`
            : allOff
              ? `This agent needs ${names} switched on. It is connected but disabled — turn it on in Apps.`
              : `This agent needs the ${names} connection. Connect it in Apps, then try again.`,
          400,
          API_ERROR_CODES.FORBIDDEN,
        ),
      }
    }
  }
  const allowMcp = modeAllowsMcp(modeId) || reachesMcp
  /**
   * `list_tools({ type: "mcp" })` delegate.
   *
   * **Request-scoped.** It closes over the one `buildMcpChatTools` result for
   * this turn, so every connect and `tools/list` it makes is thrown away when
   * the request ends. Nothing is cached in a Durable Object or at module level:
   * a DO holding MCP clients across requests stays awake and bills duration for
   * a connection nobody is using, and a module cache would leak one user's
   * connector session into another's.
   */
  let mcpInspect: ((id?: string, query?: string) => Promise<unknown>) | undefined
  if (userId && allowMcp) {
    const { buildMcpChatTools } = await import('#/lib/mcp/chat-tools.ts')
    const elicitContext =
      threadId && !isAnon ? { streamId: threadId, userId } : undefined
    const mcp = await buildMcpChatTools(
      userId,
      previousDbMessagesRaw,
      tools,
      elicitContext,
      // Narrow a sealed mode to its allow-list (required ∪ optional). An open
      // mode passes undefined and keeps every connector the user connected.
      connectorAllowList && connectorAllowList.length > 0 ? connectorAllowList : undefined,
    )
    Object.assign(tools, mcp.tools)
    mcpConnectors = mcp.connectors
    closeMcpClients = mcp.closeAll
    mcpInspect = mcp.inspect
  }

  // ── Code mode (the only door to source tools) ───────────────────────────
  //
  // The sources architecture is unchanged — frozen per thread, admission in
  // this function, `group-config` decides what exists. What changes is the
  // model's view of it: source-resolved tools (web_search, retrieve, the
  // sports/crypto/entertainment/sandbox families, datetime, weather) are NOT
  // registered directly. The model sees `code_mode` + `inspect_schema` and
  // reaches every source tool inside a program as `tools.<name>`.
  //
  // Why this is worth the indirection: the tool schemas are the first block of
  // the provider cache prefix, and ~50 of them turn over per source set. Two
  // tools do not. The model also composes calls in code — parallel fetches and
  // filtering happen before anything enters the context.
  //
  // Stays direct, deliberately:
  // - `manage_schedule` — approval-gated via elicitation; an approval flow
  //   cannot run inside a sandboxed program.
  // - `add_memory` / `delete_memory` — user-scoped writes, not source tools.
  // - `load_mcp_tool` + `mcp_*` — MCP tools are injected into the live map
  //   mid-turn; a program's host set is frozen at build.
  // Guests skip this entirely (below `if (userId)`): they keep direct tools —
  // no billing identity, a hard rate limit, and nothing to compose.
  if (userId && !tools.code_mode) {
    // Always directly callable. These never vary, so they can live in the
    // cached tool block.
    const DIRECT = new Set([
      'manage_schedule',
      'add_memory',
      'delete_memory',
      'web_search',
      'retrieve',
      'read_paper',
      'read_paper_abstract',
      'read_arxiv_paper',
      'academic_search',
      'datetime',
      'weather',
    ])
    // Sandbox is standalone compute, not a source: its tools stay direct so the
    // file cards, setup flow and background-task cards keep working.
    //
    // MCP is **not** direct: `load_mcp_tool` and the injected `mcp_*` tools are
    // reached inside a program only. `load_mcp_tool` itself must stay callable
    // from inside code_mode, so it lives in the host map like any other tool.
    const isDirect = (name: string) =>
      DIRECT.has(name) ||
      name.startsWith('sandbox_') ||
      name === 'code_mode' ||
      name === 'list_tools'

    const { buildCodeModeTool } = await import('#/lib/code-mode/tool.ts')
    const { buildInspectSchemaTool } = await import('#/lib/code-mode/inspect-schema.ts')
    const { createToolStore } = await import('#/lib/code-mode/executor.ts')

    const store = createToolStore()

    const hostTools: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {}
    const direct: Record<string, unknown> = {}
    for (const [name, t] of Object.entries(tools)) {
      const exec = (t as { execute?: unknown }).execute

      // A tool that is directly callable is ALSO callable inside a program.
      // The two are not exclusive: `web_search` is both a direct tool and
      // `tools.web_search(...)`. Excluding direct tools from the host map was
      // what made every program fail with "not a function".
      if (typeof exec === 'function' && !name.startsWith('mcp_') && name !== 'code_mode' && name !== 'list_tools') {
        const wrapped = async (args: Record<string, unknown>) => {
          const ctxForTool = toolsContext[name]
          return (exec as (a: unknown, o: unknown) => Promise<unknown>)(args, {
            context: ctxForTool,
            toolCallId: `code_mode_${name}`,
            messages: [],
          })
        }
        hostTools[name] = wrapped
        store.set(name, wrapped)
      }

      if (isDirect(name)) {
        direct[name] = t
      }
    }

    const names = store.names()

    /**
     * Copy any `mcp_*` tool the turn map now has into the store.
     *
     * `buildMcpChatTools` writes connector tools into the turn's map, which the
     * sandbox never reads. The store is what the executor resolves against, so
     * this is the bridge. Called after any action that can register connectors —
     * inspection, or a connect triggered by the program naming them.
     */
    const turnToolMap = tools
    const syncMcpTools = () => {
      for (const [name, t] of Object.entries(turnToolMap)) {
        if (!name.startsWith('mcp_') || store.has(name)) continue
        const exec = (t as { execute?: unknown }).execute
        if (typeof exec !== 'function') continue
        store.set(name, async (args) =>
          (exec as (a: unknown, o: unknown) => Promise<unknown>)(args, {
            context: toolsContext[name],
            toolCallId: `code_mode_${name}`,
            messages: [],
          }),
        )
      }
    }

    const mirrorMcp = mcpInspect
      ? async (id?: string, query?: string) => {
          const result = await mcpInspect(id, query)
          syncMcpTools()
          return result
        }
      : undefined

    /**
     * Called by the executor when a program names an `mcp_*` tool.
     *
     * The sandbox cannot await a connect, so this happens before the program
     * runs: match the named tools back to their connector, connect it, and sync.
     * A program that never names MCP costs nothing.
     */
    const ensureTools = async (requested: string[]) => {
      if (!mirrorMcp) return
      const servers = await mcpInspect!()
      const list = (servers as { connectors?: { id: string; name: string }[] }).connectors ?? []
      for (const server of list) {
        await mirrorMcp(server.id)
      }
      void requested
    }

    const inspect = buildInspectSchemaTool(hostTools, names, direct, mirrorMcp)
    const listToolsHost = async (args: Record<string, unknown>) =>
      inspect.tool.execute!(args as never, { toolCallId: 'code_mode_list_tools', messages: [] } as never) as Promise<unknown>
    hostTools.list_tools = listToolsHost
    store.set('list_tools', listToolsHost)
    const allNames = [...names, 'list_tools'].sort()

    tools = {
      ...direct,
      ...(names.length > 0
        ? {
            code_mode: buildCodeModeTool({
              tools: store,
              names: allNames,
              ensureTools,
            }),
            // Schema source is the real tool map: `hostTools` are wrapper
            // functions with no `inputSchema`, so every entry would be empty.
            list_tools: buildInspectSchemaTool(hostTools, allNames, direct, mirrorMcp).tool,
          }
        : {}),
    } as typeof tools
  }

  console.log('[api/chat] request ready:', {
    userId,
    isAnon,
    threadId,
    isNew,
    previousDbMessages: previousDbMessagesRaw.length,
    modelSlug: rawModelSlug,
    mcpConnectors: mcpConnectors.length,
  })

  return {
    startTime,
    body,
    message,
    clientMessages,
    userId,
    isAnon,
    threadId: threadId ?? null,
    isNew: Boolean(isNew),
    title,
    modeId,
    model,
    languageModel,
    byok: byok ?? false,
    councilMembers,
    reasoning,
    previousDbMessagesRaw,
    tools,
    toolsContext,
    mcpConnectors,
    portrait,
    // A scheduled run is identified by the internal header, not by a body
    // field a client could set — a client must never be able to make its own
    // chat look unattended.
    isScheduled: Boolean(internalUserId) && body.isScheduled === true,
    closeMcpClients,
    closeSandbox,
  }
}
