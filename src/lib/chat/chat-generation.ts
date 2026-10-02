/**
 * ChatGeneration — a Cloudflare Durable Object that hosts one thread's
 * active chat generation.
 *
 * One thread has at most one active generation, so the DO is named by
 * threadId (`idFromName(threadId)`). Lifecycle:
 *
 *   POST /api/chat  -> Worker validates (prepareChatRequest) then AWAITS
 *                     DO /start, which sets status=running and runs the
 *                     generation under state.waitUntil.
 *   WS connect      -> DO replays buffered chunks (SQLite) from frame 0,
 *                     then follows live via broadcast. If the generation
 *                     is not running, it sends chat:done and closes.
 *   chat:stop       -> aborts the generation (partial persisted via onAbort).
 *
 * Chunks are persisted to SQLite (`chunks` key) so a reconnecting client
 * replays every token from the start even across DO hibernation.
 */
import { setDoEnv, type AppBindings } from "#/lib/bindings.ts"
import { prepareChatRequest } from "#/lib/chat/prepare-request.ts"
import { prepareConversation } from "#/lib/chat/persist-conversation.ts"
import { formatMessagesForModel } from "#/lib/chat/format-messages.ts"
import { createGenerationState, buildModelCallbacks } from "#/lib/chat/model-hooks.ts"
import { buildSystemPrompt } from "#/lib/ai/system"
import { createLogger } from "#/lib/logger"
import { getSession } from "#/lib/auth.ts"
import type { ChatSocketPayload } from "#/lib/chat/websocket-protocol.ts"

const log = createLogger("chat", "do")

const STORAGE_CHUNKS = "chunks"
const STORAGE_STATUS = "status"
const STORAGE_USER_ID = "userId"
const STORAGE_THREAD_ID = "threadId"

export class ChatGeneration {
  state: DurableObjectState
  env: AppBindings

  private abortController: AbortController | null = null

  constructor(state: DurableObjectState, env: AppBindings) {
    this.state = state
    this.env = env
    setDoEnv(env)
  }

  // ── WebSocket plumbing ─────────────────────────────────────────────────

  async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get("Upgrade")
    if (upgrade === "websocket") {
      return this.handleWebSocket(request)
    }

    const url = new URL(request.url)
    if (url.pathname === "/start" && request.method === "POST") {
      return this.handleStart(request)
    }
    if (url.pathname === "/stop" && request.method === "POST") {
      return this.handleStop(request)
    }
    return new Response("Not found", { status: 404 })
  }

  private async handleWebSocket(request: Request): Promise<Response> {
    // Auth: the DO knows the thread's owner (stored at /start). A reconnecting
    // client must be that user (or a guest, for whom userId is null).
    const storedUserId = (await this.state.storage.get<string>(STORAGE_USER_ID)) ?? null
    if (storedUserId) {
      const session = await getSession(request.headers)
      if (session?.user?.id !== storedUserId) {
        return new Response("Unauthorized", { status: 403 })
      }
    }

    const [client, server] = Object.values(new WebSocketPair())
    this.state.acceptWebSocket(server)

    const status = await this.state.storage.get<string>(STORAGE_STATUS)

    // Replay buffered chunks from frame 0.
    const chunks = (await this.state.storage.get<unknown[]>(STORAGE_CHUNKS)) ?? []
    for (const chunk of chunks) {
      server.send(JSON.stringify({ type: "chat:chunk", chunk } as ChatSocketPayload))
    }

    // Not running (idle/done/stopped/error): the client must not hang. The
    // finished answer is already persisted to the DB; end the stream.
    if (status !== "running") {
      server.send(JSON.stringify({ type: "chat:done" } as ChatSocketPayload))
      try { server.close(1000, "Generation finished") } catch {}
      return new Response(null, { status: 101, webSocket: client })
    }

    // Running: socket stays open and receives live chunks via broadcast.
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== "string") return
    let payload: ChatSocketPayload
    try {
      payload = JSON.parse(message) as ChatSocketPayload
    } catch {
      ws.send(JSON.stringify({ type: "chat:error", error: "Invalid JSON" } as ChatSocketPayload))
      return
    }

    switch (payload.type) {
      case "chat:stop":
        this.abortController?.abort()
        log.info("stop requested via ws")
        ws.send(JSON.stringify({ type: "chat:done" } as ChatSocketPayload))
        break
      default:
        break
    }
  }

  async webSocketClose(_ws: WebSocket, code: number, reason: string, wasClean: boolean) {
    log.info(`ws close code=${code} reason=${reason} clean=${wasClean}`)
  }

  // ── Internal helpers ───────────────────────────────────────────────────

  private broadcast(payload: ChatSocketPayload) {
    const msg = JSON.stringify(payload)
    for (const s of this.state.getWebSockets()) {
      try { s.send(msg) } catch {}
    }
  }

  private async appendChunk(chunk: unknown) {
    this.broadcast({ type: "chat:chunk", chunk })
    const chunks = (await this.state.storage.get<unknown[]>(STORAGE_CHUNKS)) ?? []
    chunks.push(chunk)
    await this.state.storage.put(STORAGE_CHUNKS, chunks)
  }

  // ── Request handlers ───────────────────────────────────────────────────

  /**
   * Starts the generation for this thread. Returns 202 only after status is
   * persisted as running, so a client connecting right after the response
   * always finds a live stream. A concurrent /start is rejected with 409.
   */
  private async handleStart(request: Request): Promise<Response> {
    let body: Record<string, unknown>
    try {
      body = (await request.json()) as Record<string, unknown>
    } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400 })
    }

    const status = await this.state.storage.get<string>(STORAGE_STATUS)
    if (status === "running") {
      return new Response(JSON.stringify({ error: "Generation already running" }), { status: 409 })
    }

    const threadId = (body.threadId as string) ?? null
    if (!threadId) {
      return new Response(JSON.stringify({ error: "Missing threadId" }), { status: 400 })
    }

    const session = await getSession(request.headers)
    const userId = session?.user?.id ?? null
    if (userId) await this.state.storage.put(STORAGE_USER_ID, userId)
    await this.state.storage.put(STORAGE_THREAD_ID, threadId)

    // Reset the turn and mark running BEFORE returning.
    await this.state.storage.put(STORAGE_CHUNKS, [])
    await this.state.storage.put(STORAGE_STATUS, "running")

    // Build a synthetic Request identical to the original POST /api/chat so
    // prepareChatRequest can be reused without modification. Headers carry
    // the session cookie for auth.
    const synthetic = new Request("https://chat-generate.internal/api/chat", {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(body),
    })

    const generationPromise = this.runGeneration(synthetic, threadId)
    this.state.waitUntil(generationPromise)

    return new Response(JSON.stringify({ ok: true }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    })
  }

  private async handleStop(_request: Request): Promise<Response> {
    this.abortController?.abort()
    await this.state.storage.put(STORAGE_STATUS, "stopped")
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  }

  // ── Core generation loop ────────────────────────────────────────────────

  private async runGeneration(syntheticRequest: Request, threadId: string) {
    let closeMcpClients: (() => Promise<void>) | null = null
    try {
      const prepared = await prepareChatRequest(syntheticRequest)
      if ("error" in prepared) {
        this.broadcast({ type: "chat:error", error: "Failed to prepare request" })
        await this.state.storage.put(STORAGE_STATUS, "error")
        return
      }

      const {
        startTime,
        message,
        clientMessages,
        isNew,
        title,
        model,
        languageModel,
        reasoning,
        userId,
        previousDbMessagesRaw,
        tools,
        toolsContext,
        mcpConnectors,
      } = prepared
      closeMcpClients = prepared.closeMcpClients

      const systemPrompt = buildSystemPrompt(prepared.body.sources ?? [], undefined, mcpConnectors)

      const {
        fullMessages,
        saveDbPromise,
        titlePromise,
        isFirstPersistedMessage,
      } = prepareConversation({
        userId,
        threadId,
        isNew,
        title,
        message,
        clientMessages,
        previousDbMessagesRaw,
      })

      const formattedMessages = formatMessagesForModel(fullMessages, {
        imageParts: model.capabilities.vision,
        fileParts: model.capabilities.filePart,
      })

      this.abortController = new AbortController()

      const {
        convertToModelMessages,
        createUIMessageStream,
        pruneMessages,
        streamText,
        toUIMessageStream,
        isStepCount,
      } = await import("ai")

      const modelMessages = pruneMessages({
        messages: await convertToModelMessages(formattedMessages),
        reasoning: "before-last-message",
        toolCalls: "before-last-10-messages",
        emptyMessages: "remove",
      })

      const genState = createGenerationState()

      // Shared id for both the streamed assistant message and the DB row — if
      // they diverge, the replayed message and the persisted one duplicate.
      const assistantMsgId = crypto.randomUUID()

      const callbacks = buildModelCallbacks({
        state: genState,
        modelValue: model.value,
        threadId,
        userId,
        startTime,
        assistantMsgId,
        isFirstPersistedMessage,
        getSaveDbPromise: () => saveDbPromise,
        titlePromise,
        tools: tools as Record<string, any>,
      })

      const result = streamText({
        model: languageModel,
        messages: modelMessages,
        instructions: systemPrompt,
        ...(reasoning
          ? { reasoning: reasoning as any }
          : {}),
        temperature: model.defaults.temperature,
        maxOutputTokens: model.defaults.maxTokens,
        stopWhen: (options: any) =>
          this.abortController?.signal.aborted ? true : isStepCount(20)(options),
        abortSignal: this.abortController.signal,
        ...(Object.keys(tools).length > 0 ? { tools, toolsContext: toolsContext as any } : {}),
        ...callbacks,
      })

      log.info("generation started", { threadId, model: model.value })

      const uiStream = createUIMessageStream({
        execute: async ({ writer }) => {
          writer.merge(
            toUIMessageStream({
              stream: result.stream,
              generateMessageId: () => assistantMsgId,
              messageMetadata: ({ part }) => {
                if (part.type !== "finish") return undefined
                return {
                  model: model.value,
                  usage: {
                    promptTokens: part.totalUsage?.inputTokens ?? 0,
                    completionTokens: part.totalUsage?.outputTokens ?? 0,
                    totalTokens:
                      (part.totalUsage?.inputTokens ?? 0) + (part.totalUsage?.outputTokens ?? 0),
                  },
                  durationSec: (Date.now() - startTime) / 1000,
                  status: 200,
                }
              },
            }).pipeThrough(
              new TransformStream({
                transform: (chunk: any, controller) => {
                  controller.enqueue(chunk)
                  if (chunk.type === "text-delta") genState.partialStepText += chunk.delta ?? ""
                  else if (chunk.type === "reasoning-delta") genState.partialStepReasoning += chunk.delta ?? ""
                  else if (chunk.type === "start-step") {
                    genState.partialStepText = ""
                    genState.partialStepReasoning = ""
                  }
                },
              }),
            ),
          )

          const generatedTitle = await Promise.race([
            titlePromise,
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
            new Promise<null>((resolve) => {
              if (this.abortController?.signal.aborted) { resolve(null); return }
              this.abortController?.signal.addEventListener("abort", () => resolve(null), { once: true })
            }),
          ])
          if (generatedTitle) {
            this.broadcast({ type: "chat:title", title: generatedTitle } as ChatSocketPayload)
          }
        },
      })

      const reader = uiStream.getReader()
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done || !value) break
          await this.appendChunk(value)
        }
      } catch (err) {
        log.error("stream read error", err)
        await this.state.storage.put(STORAGE_STATUS, "error")
        this.broadcast({ type: "chat:error", error: "Stream error" } as ChatSocketPayload)
        return
      } finally {
        reader.releaseLock()
      }

      const wasAborted = this.abortController?.signal.aborted ?? false
      const finalStatus = wasAborted ? "stopped" : "done"
      await this.state.storage.put(STORAGE_STATUS, finalStatus)

      this.broadcast({ type: "chat:done" } as ChatSocketPayload)
      this.broadcast({ type: "chat:ready" } as ChatSocketPayload)

      log.info("generation finished", { threadId, status: finalStatus })
    } catch (err) {
      log.error("generation failed", err)
      await this.state.storage.put(STORAGE_STATUS, "error")
      this.broadcast({ type: "chat:error", error: "Generation failed" } as ChatSocketPayload)
    } finally {
      if (closeMcpClients) {
        await closeMcpClients().catch((err) => log.warn("failed to close MCP clients", err))
      }
    }
  }
}