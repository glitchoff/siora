/**
 * ChatBox — orchestrator for a live conversation.
 *
 * Composition only; behavior lives in the modules beside it:
 *
 * - use-chat-controller.ts → generation lifecycle (send/regenerate/stop)
 *   wiring the zustand thread store to the AI SDK's `useChat`
 * - chat-layout.tsx        → presentation shell (list, scroll, composer)
 * - message-item.tsx       → memoized per-message renderer
 *
 * The inner component is keyed on `chatVersion`, which the store bumps on every
 * completed switch — so changing threads fully resets `useChat` rather than
 * diffing message arrays across conversations.
 *
 * Note: no anon model clamp here. `/api/chat` serves every guest the full
 * public catalog, so there is nothing to restrict the picker to.
 */
import { useChatStore } from '#/lib/stores/chat.ts'
import { useChatController } from './chat-box/use-chat-controller.ts'
import { ChatLayout } from './chat-box/chat-layout.tsx'

export function ChatBox() {
  const chatVersion = useChatStore(s => s.chatVersion)
  return <ChatBoxInner key={chatVersion} />
}

function ChatBoxInner() {
  const controller = useChatController()
  return <ChatLayout controller={controller} />
}
