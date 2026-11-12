/**
 * Guest stream client — reads the POST response instead of a WebSocket.
 *
 * A guest request never reaches the Durable Object (see
 * `#/lib/chat/guest-generation`), so there is no socket to attach and nothing
 * to replay: the reply arrives on the response to `POST /api/chat` itself.
 *
 * The response is the AI SDK's UI message stream, sent as server-sent events.
 * The SDK's `readUIMessageStream` consumes already-decoded chunks, and the only
 * byte-level entry point it exports is a server-side Response helper — so the
 * SSE framing is decoded here and the SDK still does the accumulation.
 *
 * Deliberately has no reconnect: a guest owns no transcript, so a dropped
 * connection has nothing to resume from. It surfaces an error and the user
 * sends again — which is what the previous behaviour effectively did anyway,
 * since the resume effect skips anonymous users.
 */
import { readUIMessageStream, type UIMessage, type UIMessageChunk } from 'ai'

export interface GuestStreamHandlers {
  onMessage: (message: UIMessage) => void
  onDone: () => void
  onError: (error: string) => void
}

/** Decode SSE frames into parsed UI message chunks. */
function decodeUiMessageStream(body: ReadableStream<Uint8Array>): ReadableStream<UIMessageChunk> {
  const decoder = new TextDecoder()
  let buffer = ''
  return body.pipeThrough(
    new TransformStream<Uint8Array, UIMessageChunk>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true })
        let cut = buffer.indexOf('\n\n')
        while (cut !== -1) {
          const frame = buffer.slice(0, cut)
          buffer = buffer.slice(cut + 2)
          for (const line of frame.split('\n')) {
            if (!line.startsWith('data:')) continue
            const raw = line.slice(5).trim()
            if (!raw) continue
            try {
              controller.enqueue(JSON.parse(raw) as UIMessageChunk)
            } catch {
              // One malformed frame must not discard a reply mid-read.
            }
          }
          cut = buffer.indexOf('\n\n')
        }
      },
    }),
  )
}

/**
 * Consume a guest chat response.
 *
 * Returns as soon as the response is accepted; delivery happens via handlers.
 * A non-OK response is surfaced through `onError` rather than thrown, so the
 * caller has one failure path for both HTTP and stream errors.
 */
export async function readGuestStream(
  res: Response,
  handlers: GuestStreamHandlers,
): Promise<void> {
  if (!res.ok || !res.body) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string }
    handlers.onError(
      res.status === 409
        ? 'A reply is already being generated in this thread.'
        : errBody.error ?? 'Failed to start generation',
    )
    return
  }

  try {
    for await (const message of readUIMessageStream({ stream: decodeUiMessageStream(res.body) })) {
      handlers.onMessage(message)
    }
    handlers.onDone()
  } catch (err) {
    console.error('[guest-stream] failed', err)
    handlers.onError(err instanceof Error ? err.message : 'Stream failed')
  }
}
