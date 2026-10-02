/**
 * WebSocket frame types for the chat generation protocol.
 *
 * The DO and the client communicate via JSON frames sent as WebSocket text
 * messages. Each frame is a single object with a `type` discriminator.
 *
 * Generation is started exclusively via POST /api/chat (which awaits the DO's
 * /start), so the client WebSocket is listen-only plus `chat:stop`.
 */
export type ClientToServerPayload = { type: "chat:stop" }

export type ServerToClientPayload =
  | { type: "chat:chunk"; chunk: unknown }
  | { type: "chat:done" }
  | { type: "chat:ready" }
  | { type: "chat:title"; title: string }
  | { type: "chat:error"; error: string }

export type ChatSocketPayload = ClientToServerPayload | ServerToClientPayload