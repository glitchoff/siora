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
import type { UIMessage, UIMessageChunk } from "ai"
import type { ChatSocketPayload } from "#/lib/chat/websocket-protocol.ts"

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
}

export interface StreamHandle {
  close: () => void
  /** True while the socket is open or still connecting. */
  isOpen: () => boolean
}

interface DraftPart {
  kind: "text" | "reasoning"
  id: string
  text: string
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
  let received = 0
  let emptyReplayFired = false

  function resetDraft() {
    messageId = null
    metadata = undefined
    parts.length = 0
    intake = []
    doneFrame = false
  }

  function buildMessage(): UIMessage {
    return {
      id: messageId ?? `draft-${threadId}`,
      role: "assistant",
      parts: parts.map((p) =>
        p.kind === "text"
          ? { type: "text", text: p.text }
          : { type: "reasoning", text: p.text },
      ),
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
        const part = parts.find((p) => p.id === c.id)
        if (part) part.text += c.delta ?? ""
        emit()
        break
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
          console.error("[stream] error frame", payload.error)
          // If this connection applied no chunks (pure listener that attached
          // too late, or an empty generation), keep listening instead of dying.
          doneFrame = received > 0
          break
        case "chat:done":
        case "chat:ready":
          // Terminate only if this connection rendered something; a pure
          // listener stays open for the next generation.
          doneFrame = received > 0
          if (!doneFrame) {
            console.debug("[stream] idle done frame — listening on")
            // A replay that comes back empty means the generation finished
            // and the DO reclaimed its storage — the answer is in the DB.
            if (replay && !emptyReplayFired) {
              emptyReplayFired = true
              handlers.onEmptyReplay?.()
            }
          }
          break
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
      return !closed && ws !== null && ws.readyState <= WebSocket.OPEN
    },
  }
}
