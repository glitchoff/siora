/**
 * WebSocket-based ChatTransport for resumable streams via a per-thread DO.
 *
 * `sendMessages` starts the generation with POST /api/chat (awaited by the
 * DO), then opens a WebSocket to the thread's DO and pushes UIMessageChunks
 * into a ReadableStream that the hook consumes.
 * `reconnectToStream` skips the POST and connects directly — the DO is already
 * running and replays buffered chunks from frame 0, then follows live.
 *
 * The DO is keyed by threadId: one thread has at most one active generation.
 */
import type { ChatTransport, UIMessage, UIMessageChunk } from "ai"
import type { ChatSocketPayload } from "#/lib/chat/websocket-protocol.ts"

export type WebSocketTransportOptions = {
  /** Base WebSocket URL, e.g. `wss://host/api/chat/ws` */
  api: string
  /**
   * Called by `sendMessages` to start the generation server-side
   * (POST /api/chat). Resolves once the DO has begun generation.
   */
  onStart?: (opts: { messages: UIMessage[]; chatId: string }) => Promise<void>
}

function getWsUrl(base: string, threadId: string): string {
  const url = new URL(base, typeof window !== "undefined" ? window.location.href : "https://localhost")
  url.searchParams.set("threadId", threadId)
  return url.toString().replace(/^http/, "ws")
}

function connectWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    ws.onopen = () => resolve(ws)
    ws.onerror = () => reject(new Error("WebSocket connection failed"))
  })
}

/**
 * Wraps a WebSocket into a ReadableStream<UIMessageChunk>.
 * `chat:chunk` frames are enqueued; `chat:done` closes the stream cleanly;
 * `chat:error` errors the stream.
 */
function createStreamFromSocket(ws: WebSocket): ReadableStream<UIMessageChunk> {
  let closed = false
  return new ReadableStream({
    start(controller) {
      ws.onmessage = (event) => {
        if (typeof event.data !== "string") return
        try {
          const payload = JSON.parse(event.data) as ChatSocketPayload
          if (payload.type === "chat:chunk") {
            controller.enqueue(payload.chunk as UIMessageChunk)
          } else if (payload.type === "chat:done") {
            if (!closed) {
              closed = true
              controller.close()
            }
          } else if (payload.type === "chat:error") {
            if (!closed) {
              closed = true
              controller.error(new Error(payload.error))
            }
          }
        } catch {
          // malformed frame — drop silently
        }
      }

      ws.onclose = () => {
        // A clean close after chat:done is already handled above. An
        // unexpected close errors the stream so the hook surfaces it.
        if (!closed) {
          closed = true
          try {
            controller.error(new Error("WebSocket closed unexpectedly"))
          } catch {
            // already errored
          }
        }
      }
    },
    cancel() {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try { ws.close(1000, "Client cancelled") } catch {}
      }
    },
  })
}

export class WebSocketChatTransport implements ChatTransport<UIMessage> {
  private api: string
  private onStart?: WebSocketTransportOptions["onStart"]

  constructor(options: WebSocketTransportOptions) {
    this.api = options.api
    this.onStart = options.onStart
  }

  async sendMessages(options: {
    trigger: "submit-message" | "regenerate-message"
    chatId: string
    messageId: string | undefined
    messages: UIMessage[]
    abortSignal: AbortSignal | undefined
  }): Promise<ReadableStream<UIMessageChunk>> {
    // Phase 1: start the generation. POST /api/chat awaits the DO's /start,
    // so when we open the WebSocket below the generation is already running.
    if (this.onStart) {
      await this.onStart({ messages: options.messages, chatId: options.chatId })
    }

    // Phase 2: connect to the thread's DO and consume chunks.
    const ws = await connectWs(getWsUrl(this.api, options.chatId))
    return createStreamFromSocket(ws)
  }

  async reconnectToStream(options: {
    chatId: string
    abortSignal?: AbortSignal
  }): Promise<ReadableStream<UIMessageChunk> | null> {
    const ws = await connectWs(getWsUrl(this.api, options.chatId))
    return createStreamFromSocket(ws)
  }
}