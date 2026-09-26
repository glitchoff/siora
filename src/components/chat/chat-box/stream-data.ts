/**
 * Handler for transient `data-*` parts emitted on the chat stream.
 *
 * The server writes a `data-title` part while generating the first reply.
 * Other data parts (`data-stream-id`, `data-feature-usage`,
 * `data-appendMessage`, `data-elicitation`) are out of scope for now —
 * their cases are kept as a map for when their features land.
 */
import { useChatStore } from "#/lib/stores/chat";

type DataPartPayload = { type: string; data?: unknown };

export function applyStreamDataPart(part: DataPartPayload) {
  const d = (part.data ?? {}) as Record<string, unknown>;

  switch (part.type) {
    case "data-title": {
      const title = d.title as string | undefined;
      const { currentId, updateThreadTitleLocally } = useChatStore.getState();
      if (title && currentId) updateThreadTitleLocally(currentId, title);
      break;
    }
    default:
      break;
  }
}