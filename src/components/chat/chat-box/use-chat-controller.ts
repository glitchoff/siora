"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { toast } from "sonner";
import { useUserStore } from "#/lib/use-user";
import { useChatStore } from "#/lib/stores/chat";
import { useSourceStore } from "#/lib/stores/source";
import { applyStreamDataPart } from "./stream-data";
import { messageHasFirstToken } from "./types";

export type ChatController = ReturnType<typeof useChatController>;

function useChatTransport() {
  const currentId = useChatStore((s) => s.currentId);
  const user = useUserStore((s) => s.user);

  return useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ messages }) => {
          const { selectedModelSlug, selectedReasoning, currentTitle } =
            useChatStore.getState();
          const sources = useSourceStore.getState().sources;
          const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
          const isNew = messages.length === 1;

          if (isNew && currentId && !user?.anon) {
            useChatStore.getState().addThreadToList({
              id: currentId,
              title: currentTitle || "New Chat",
              pinned: false,
              updatedAt: new Date().toISOString(),
            });
          }

          const latestUserMessage = [...messages]
            .reverse()
            .find((m) => m.role === "user");

          return {
            body: {
              message: latestUserMessage ?? messages[messages.length - 1],
              modelSlug: selectedModelSlug,
              threadId: currentId,
              sources,
              timezone: tz,
              ...(selectedReasoning ? { reasoning: selectedReasoning } : {}),
              ...(isNew ? { isNew: true, title: currentTitle } : {}),
            },
          };
        },
      }),
    [currentId, user],
  );
}

export function useChatController() {
  const user = useUserStore((s) => s.user);
  const currentId = useChatStore((s) => s.currentId);
  const currentMessages = useChatStore((s) => s.currentMessages);
  const currentMetadata = useChatStore((s) => s.currentMetadata);
  const isThreadLoading = useChatStore((s) => s.isThreadLoading);

  const transport = useChatTransport();

  const {
    messages,
    sendMessage,
    status,
    regenerate,
    stop,
    error,
    clearError,
  } = useChat({
    id: currentId ?? undefined,
    messages: currentMessages,
    transport,
    onData: applyStreamDataPart,
  });

  // ── Error surface ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!error) return;
    toast.error(error.message || "Something went wrong");
    clearError();
  }, [error, clearError]);

  // ── Message cache for instant thread switches ─────────────────────────────
  useEffect(() => {
    if (currentId && messages.length > 0) {
      import("#/lib/message-cache").then(({ cacheThread }) => {
        cacheThread(currentId, messages, currentMetadata);
      });
    }
  }, [messages, currentId, currentMetadata]);

  // ── TTFT tracking ────────────────────────────────────────────────────────
  const ttftStartRef = useRef<number | null>(null);
  const [ttftByMessage, setTtftByMessage] = useState<Record<string, number>>({});

  useEffect(() => {
    if (status === "submitted") {
      ttftStartRef.current ??= performance.now();
      return;
    }
    if ((status === "streaming" || status === "ready") && ttftStartRef.current !== null) {
      const last = [...messages].reverse().find((m) => m.role === "assistant");
      if (last && messageHasFirstToken(last)) {
        const ttft = Math.round(performance.now() - ttftStartRef.current);
        ttftStartRef.current = null;
        setTtftByMessage((prev) => (prev[last.id] ? prev : { ...prev, [last.id]: ttft }));
      }
    }
  }, [status, messages]);

  // ── Branch ───────────────────────────────────────────────────────────────
  const branchThread = useChatStore((s) => s.branchThread);
  const branchingMsgId = useChatStore((s) => s.branchingMsgId);

  const onBranch = (messageId: string) => {
    void branchThread(messageId);
  };

  return {
    chatId: currentId ?? "",
    messages,
    sendMessage,
    status,
    regenerate,
    stop,
    isLoading: isThreadLoading,
    ttftByMessage,
    onBranch,
    branchingMsgId,
    user,
  };
}