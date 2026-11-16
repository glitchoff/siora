/**
 * Low-level chat stream client — no AI SDK resume machinery.
 *
 * Owns the entire client side of a chat generation:
 *  - WebSocket connection to the thread's Durable Object (`/api/chat/ws?threadId=`)
 *  - The DO replays all buffered chunks from frame 0 and follows the live
 *    generation, so the same code path serves BOTH first-send and reconnect
 *    after reload/navigation.
 *  - Incoming frames enter an intake queue and are applied by an adaptive
 *    pacer — the replay runs slightly BEHIND the live stream (like
 *    resumable-stream consumers) instead of bursting into the renderer.
 *  - If the socket dies abnormally it auto-reconnects: the DO replay is
 *    idempotent (frame 0 restart, fresh draft), so a retry is always safe.
 *
 * Nothing here touches React or the SDK — callers wire the output into
 * whatever state container they use.
 */
import { parsePartialJson, type UIMessage, type UIMessageChunk } from "ai"
import type { ElicitationRequest } from "@ai-sdk/mcp"
import type { ChatSocketPayload } from "#/lib/chat/websocket-protocol.ts"
import type { LiveTaskStatus } from "#/lib/stores/tasks"

export type ChatStreamStatus = "ready" | "submitted" | "streaming" | "error"

export interface StreamHandlers {
  /** Emitted whenever the draft changes (throttled). */
  onMessage: (message: UIMessage) => void
  /** The stream ended cleanly (generation done, stopped, or already finished). */
  onDone: () => void
  /** The stream failed after exhausting retries. Partial draft already flushed. */
  onError: (error: string) => void
  /** A title for the thread arrived on the stream. */
  onTitle: (title: string) => void
  /**
   * A replay request ended with nothing to apply — the generation finished
   * and its storage was reclaimed. The caller should reload the thread from
   * the DB (the persisted assistant is there).
   */
  onEmptyReplay?: () => void
  /** An MCP elicitation/approval request arrived and needs a browser answer. */
  onElicitation?: (id: string, request: ElicitationRequest) => void
  /** A pending MCP elicitation was cancelled server-side (timeout/abort). */
  onElicitationClose?: (id: string) => void
  /**
   * A background task changed state. Fires the moment the Sandbox DO reports
   * it, so the task card updates without waiting for the model to poll.
   */
  onTask?: (data: {
    taskId: string
    status: LiveTaskStatus
    label?: string
    exitCode?: number | null
    elapsedSec?: number
    tail?: string
  }) => void
  /**
   * Per-agent sandbox provisioning progress. Setup runs before the model's
   * first tool call, so this arrives before any streamed content.
   */
  onSetup?: (data: {
    phase: "warming" | "checking" | "installing" | "ready" | "failed"
    message: string
    agentId?: string
    cached?: boolean
    installed?: string[]
  }) => void
}

export interface StreamHandle {
  close: () => void
  /** True while the socket is open or still connecting. */
  isOpen: () => boolean
  /** Sends an MCP elicitation answer to the DO. */
  sendElicitation: (id: string, action: "accept" | "decline" | "cancel", content?: Record<string, unknown>) => void
}

interface DraftTextPart {
  kind: "text" | "reasoning"
  id: string
  text: string
}

type ToolState =
  | "input-streaming"
  | "input-available"
  | "output-available"
  | "output-error"

interface DraftToolPart {
  kind: "tool"
  toolCallId: string
  toolName: string
  dynamic: boolean
  state: ToolState
  input?: unknown
  output?: unknown
  errorText?: string
  title?: string
  /** MCP App descriptor — stored bare, matching the persisted part shape. */
  toolMetadata?: unknown
  providerExecuted?: boolean
  preliminary?: boolean
}

type DraftPart = DraftTextPart | DraftToolPart

/** Per-call accumulator for streaming tool input (raw JSON text). */
interface PartialToolCall {
  text: string
  /** Length of the longest text already parsed and applied — regression guard. */
  applied: number
}

const EMIT_INTERVAL_MS = 40
const PACE_INTERVAL_MS = 50
const MAX_ATTEMPTS = 3

function wsUrl(threadId: string, replay: boolean): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws"
  const url = `${proto}://${window.location.host}/api/chat/ws?threadId=${encodeURIComponent(threadId)}`
  return replay ? `${url}&replay=1` : url
}

/**
 * Connects to the thread's generation stream. Returns the handle
 * synchronously; all delivery happens via handlers.
 *
 * `replay` asks the DO for the buffered frames from the start of the current
 * (or just-finished) generation — used by a client whose last message is a
 * user message. Plain listeners pass false and only hear live frames.
 */
export function connectChatStream(
  threadId: string,
  handlers: StreamHandlers,
  opts?: { replay?: boolean },
): StreamHandle {
  let ws: WebSocket | null = null
  const replay = opts?.replay ?? false
  let closed = false
  let done = false
  let attempt = 0

  // Intake queue + pacer state
  let intake: UIMessageChunk[] = []
  let doneFrame = false
  let paceTimer: ReturnType<typeof setInterval> | null = null
  let emitTimer: ReturnType<typeof setTimeout> | null = null
  let lastEmit = 0

  // Assistant draft state
  let messageId: string | null = null
  let metadata: Record<string, unknown> | undefined = undefined
  const parts: DraftPart[] = []
  const partialToolCalls = new Map<string, PartialToolCall>()
  let received = 0
  let emptyReplayFired = false
  /**
   * True once this connection has seen the `start` chunk of a generation.
   *
   * Distinct from `received > 0` (chunks *applied*): the pacer lags the socket,
   * so a `chat:done` can arrive while a replay is still draining. This flag is
   * set synchronously from the frame itself, which is what makes it safe to
   * decide "is this an idle listener or a finished stream" (TICKET-096).
   */
  let startedGeneration = false

  function resetDraft() {
    messageId = null
    metadata = undefined
    parts.length = 0
    partialToolCalls.clear()
    intake = []
    doneFrame = false
    // A reconnect replays from frame 0 and will send `start` again; until it
    // does, this connection has not started a generation.
    startedGeneration = false
  }

  function findToolPart(toolCallId: string): DraftToolPart | undefined {
    return parts.find(
      (p): p is DraftToolPart => p.kind === "tool" && p.toolCallId === toolCallId,
    )
  }

  /**
   * Creates the tool part if we never saw its `tool-input-start` (a replay or
   * reconnect can begin mid-call, and provider-executed tools skip straight to
   * `tool-output-available`).
   */
  function ensureToolPart(
    toolCallId: string,
    toolName: string,
    init: Partial<DraftToolPart> = {},
  ): DraftToolPart {
    const existing = findToolPart(toolCallId)
    if (existing) return existing
    const part: DraftToolPart = {
      kind: "tool",
      toolCallId,
      toolName,
      dynamic: init.dynamic ?? false,
      state: init.state ?? "input-streaming",
      ...init,
    }
    parts.push(part)
    return part
  }

  /** Maps the internal draft onto the UI part shape the renderers expect. */
  function toUiPart(part: DraftPart): Record<string, unknown> {
    if (part.kind !== "tool") {
      return part.kind === "text"
        ? { type: "text", text: part.text }
        : { type: "reasoning", text: part.text }
    }
    const { kind: _kind, toolCallId, toolName, dynamic, ...rest } = part
    return {
      // `dynamic-tool` carries the name in its own field; everything else
      // encodes it in the type. `extractToolPartData` branches on exactly this.
      type: dynamic ? "dynamic-tool" : `tool-${toolName}`,
      toolCallId,
      ...(dynamic ? { toolName } : {}),
      ...rest,
    }
  }

  function buildMessage(): UIMessage {
    return {
      id: messageId ?? `draft-${threadId}`,
      role: "assistant",
      parts: parts.map(toUiPart) as UIMessage["parts"],
      ...(metadata ? { metadata } : {}),
    }
  }

  function emit(force = false) {
    if (!messageId) return
    const now = Date.now()
    if (!force && now - lastEmit < EMIT_INTERVAL_MS) {
      if (emitTimer) return
      emitTimer = setTimeout(() => {
        emitTimer = null
        emit(true)
      }, EMIT_INTERVAL_MS - (now - lastEmit))
      return
    }
    lastEmit = now
    handlers.onMessage(buildMessage())
  }

  function clearTimers() {
    if (emitTimer) {
      clearTimeout(emitTimer)
      emitTimer = null
    }
    if (paceTimer) {
      clearInterval(paceTimer)
      paceTimer = null
    }
  }

  function finish(reason: "done" | "error" | "closed", error?: string) {
    if (done) return
    clearTimers()
    if (messageId) emit(true)
    done = true
    if (reason === "error") {
      handlers.onError(error ?? "Stream failed")
    } else {
      handlers.onDone()
    }
  }

  function applyChunk(chunk: UIMessageChunk) {
    const c = chunk as any
    received++
    switch (c.type) {
      case "start": {
        // A persistent listener sees a NEW generation start (possibly from
        // another tab) — reset the draft so it renders the fresh reply.
        if (messageId && c.messageId && c.messageId !== messageId) {
          resetDraft()
        }
        startedGeneration = true
        messageId = c.messageId ?? messageId
        emit(true)
        break
      }
      case "text-start":
      case "reasoning-start": {
        parts.push({
          kind: c.type === "text-start" ? "text" : "reasoning",
          id: c.id ?? `part-${parts.length}`,
          text: "",
        })
        break
      }
      case "text-delta":
      case "reasoning-delta": {
        const part = parts.find(
          (p): p is DraftTextPart => p.kind !== "tool" && p.id === c.id,
        )
        if (part) part.text += c.delta ?? ""
        emit()
        break
      }
      case "tool-input-start": {
        partialToolCalls.set(c.toolCallId, { text: "", applied: 0 });
        ensureToolPart(c.toolCallId, c.toolName, {
          dynamic: c.dynamic ?? false,
          state: "input-streaming",
          input: undefined,
          title: c.title,
          toolMetadata: c.toolMetadata,
          providerExecuted: c.providerExecuted,
        });
        emit();
        break;
      }
      case "tool-input-delta": {
        const partial = partialToolCalls.get(c.toolCallId);
        const part = findToolPart(c.toolCallId);
        if (!partial || !part) break;
        partial.text += c.inputTextDelta ?? "";
        const length = partial.text.length;
        // parsePartialJson is async and the applier is sync (it runs on a
        // setInterval tick), so resolve out of band. `applied` stops a
        // slower earlier parse from overwriting a newer one.
        const seen = length;
        void parsePartialJson(partial.text).then(({ value }) => {
          if (partial.applied > seen) return;
          partial.applied = seen;
          const current = findToolPart(c.toolCallId);
          if (!current || current.state !== "input-streaming") return;
          current.input = value;
          emit(true);
        });
        break;
      }
      case "tool-input-available": {
        partialToolCalls.delete(c.toolCallId);
        const part = ensureToolPart(c.toolCallId, c.toolName, {
          dynamic: c.dynamic ?? false,
        });
        part.state = "input-available";
        part.input = c.input;
        part.title = c.title ?? part.title;
        // The descriptor must land bare on the part — `getMcpAppFromPart` reads
        // `part.toolMetadata` directly, matching the persisted shape.
        part.toolMetadata = c.toolMetadata ?? part.toolMetadata;
        part.providerExecuted = c.providerExecuted ?? part.providerExecuted;
        emit();
        break;
      }
      case "tool-input-error": {
        partialToolCalls.delete(c.toolCallId);
        const part = ensureToolPart(c.toolCallId, c.toolName, {
          dynamic: c.dynamic ?? false,
        });
        part.state = "output-error";
        part.input = c.input;
        part.errorText = c.errorText;
        part.toolMetadata = c.toolMetadata ?? part.toolMetadata;
        emit();
        break;
      }
      case "tool-output-available": {
        partialToolCalls.delete(c.toolCallId);
        // `tool-output-available` carries no toolName, so a provider-executed
        // call that never sent input frames needs the placeholder's name.
        const existing = findToolPart(c.toolCallId);
        const part = ensureToolPart(c.toolCallId, existing?.toolName ?? "tool", {
          dynamic: c.dynamic ?? existing?.dynamic ?? false,
        });
        part.state = "output-available";
        part.output = c.output;
        part.preliminary = c.preliminary;
        part.toolMetadata = c.toolMetadata ?? part.toolMetadata;
        part.providerExecuted = c.providerExecuted ?? part.providerExecuted;
        emit();
        break;
      }
      case "tool-output-error": {
        partialToolCalls.delete(c.toolCallId);
        const existing = findToolPart(c.toolCallId);
        const part = ensureToolPart(c.toolCallId, existing?.toolName ?? "tool", {
          dynamic: c.dynamic ?? existing?.dynamic ?? false,
        });
        part.state = "output-error";
        part.errorText = c.errorText;
        part.toolMetadata = c.toolMetadata ?? part.toolMetadata;
        part.providerExecuted = c.providerExecuted ?? part.providerExecuted;
        emit();
        break;
      }
      case "finish": {
        if (c.messageMetadata) metadata = c.messageMetadata
        emit()
        break
      }
      case "data-title": {
        try {
          const d = typeof c.data === "string" ? JSON.parse(c.data) : c.data
          if (d?.title) handlers.onTitle(String(d.title))
        } catch {}
        break
      }
      default:
        // start-step / finish-step / *-end / other data parts: ignored.
        break
    }
  }

  function startPacer() {
    if (paceTimer) return
    paceTimer = setInterval(() => {
      if (intake.length === 0) {
        if (doneFrame) finish("done")
        return
      }
      // Adaptive: drains a backlog geometrically (halves every tick, min 3)
      // so the replay trails live by at most a few hundred ms and always
      // catches up; live trickle is applied almost immediately.
      const take = Math.max(3, Math.ceil(intake.length / 4))
      for (let i = 0; i < take && intake.length > 0; i++) {
        applyChunk(intake.shift() as UIMessageChunk)
      }
      if (doneFrame && intake.length === 0) finish("done")
    }, PACE_INTERVAL_MS)
  }

  function connect() {
    let socket: WebSocket
    try {
      socket = new WebSocket(wsUrl(threadId, replay))
    } catch (err) {
      handlers.onError(`Failed to open stream: ${String(err)}`)
      done = true
      return
    }
    ws = socket
    received = 0
    emptyReplayFired = false

    socket.onmessage = (event) => {
      if (typeof event.data !== "string") return
      let payload: ChatSocketPayload
      try {
        payload = JSON.parse(event.data) as ChatSocketPayload
      } catch {
        return
      }
      switch (payload.type) {
        case "chat:chunk":
          intake.push(payload.chunk as UIMessageChunk)
          startPacer()
          break
        case "chat:title":
          if (payload.title) handlers.onTitle(payload.title)
          break
        case "chat:error":
          console.error("[stream] error frame", payload.error);
          // A server-side error (insufficient credits, stream failure) must
          // surface to the user, not silently end the stream. Finish with the
          // error so the controller shows it; `done` guards against the
          // `chat:done` frame that may follow.
          finish("error", payload.error);
          break;
        case "chat:elicitation":
          handlers.onElicitation?.(payload.data.id, payload.data.request)
          break
        case "chat:elicitation-close":
          handlers.onElicitationClose?.(payload.data.id)
          break
        case "chat:task":
          handlers.onTask?.(payload.data)
          break
        case "chat:setup":
          handlers.onSetup?.(payload.data)
          break
        case "chat:done":
        case "chat:ready": {
          // `chat:done` means the SERVER has nothing more, not that this client
          // has consumed everything. It must not terminate a stream with frames
          // still queued: the pacer applies a few chunks per tick, so on a long
          // replay the done frame can arrive mid-drain and truncate the reply
          // (TICKET-096). Setting the flag and letting the pacer exit when the
          // intake empties is the only safe order.
          //
          // The one case that must NOT terminate: a plain listener that never
          // started a generation. The DO sends `chat:done` on every settle, and
          // that socket has to stay open for the next turn. "Never started" is
          // tracked explicitly rather than inferred from `received`, which is a
          // count of applied chunks.
          if (!startedGeneration) {
            console.debug("[stream] idle done frame — listening on")
            // A replay that comes back empty means the generation finished and
            // the DO reclaimed its storage — the answer is in the DB.
            if (replay && !emptyReplayFired) {
              emptyReplayFired = true
              handlers.onEmptyReplay?.()
            }
            break
          }
          doneFrame = true
          if (intake.length === 0) finish("done")
          break
        }
        default:
          break
      }
    }

    socket.onerror = () => {
      console.error("[stream] ws error", { attempt, received })
    }

    socket.onclose = (event) => {
      console.debug("[stream] ws closed", {
        code: event.code,
        attempt,
        received,
        pending: intake.length,
        done,
      })
      if (done || closed) return
      // Abnormal close before the stream finished: the DO replay is
      // idempotent, so retry with a fresh draft.
      if (event.code !== 1000 && attempt < MAX_ATTEMPTS) {
        attempt++
        const delay = 400 * attempt
        console.debug("[stream] retrying", { attempt, delay })
        clearTimers()
        resetDraft()
        setTimeout(() => {
          if (!done && !closed) connect()
        }, delay)
        return
      }
      finish("closed")
    }
  }

  connect()

  return {
    close() {
      if (closed) return
      closed = true
      done = true
      clearTimers()
      try { ws?.close(1000, "Client closed") } catch {}
    },
    isOpen() {
      return !closed && ws !== null && ws.readyState <= WebSocket.OPEN;
    },
    sendElicitation(id, action, content) {
      if (closed || !ws || ws.readyState !== WebSocket.OPEN) return
      const payload: ChatSocketPayload = {
        type: "chat:elicitation-response",
        data: { id, action, ...(content !== undefined ? { content } : {}) },
      }
      try {
        ws.send(JSON.stringify(payload))
      } catch {}
    },
  }
}
