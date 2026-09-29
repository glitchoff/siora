"use client";

import { useEffect, useMemo, useRef } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { toast } from "sonner";
import { useUserStore } from "#/lib/use-user";
import { useChatStore } from "#/lib/stores/chat";
import { useSourceStore } from "#/lib/stores/source";
import { getPosthog } from "#/lib/posthog";
import { parseApiError, presentApiError } from "#/lib/api-errors";
import { applyStreamDataPart } from "./stream-data";

export type ChatController = ReturnType<typeof useChatController>;

/** Fires a PostHog `$ai_generation` event; never throws into React. */
function trackGeneration(payload: Record<string, unknown>) {
  try {
    void getPosthog().then((posthog) => posthog.capture("$ai_generation", payload));
  } catch (err) {
    console.error("Failed to capture PostHog LLM event:", err);
  }
}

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
    // Batch rapid stream deltas (~5ms) so the message tree doesn't re-render on
    // every token — avoids render thrash / update-depth during long streams.
    throttle: 5,
  });

  // ── Error surface ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!error) return;
    // The transport hands us the raw response body as `error.message`, so map a
    // known `code` to real copy + a recovery action instead of printing JSON.
    const parsed = parseApiError(error);
    const presented = presentApiError(parsed?.code);
    const msg = presented.description
      ? `${presented.title} ${parsed?.error ?? ''}`.trim()
      : presented.title;
    trackGeneration({
      $ai_model: useChatStore.getState().selectedModelSlug || "unknown",
      $ai_input_tokens: 0,
      $ai_output_tokens: 0,
      $ai_latency: 0,
      $ai_http_status: msg.includes("402") || msg.includes("credits") ? 402 : 500,
    });
    toast.error(presented.title, {
      description: presented.description ?? parsed?.error,
      ...(presented.action
        ? {
            action: {
              label: presented.action.label,
              ...(presented.action.href
                ? { onClick: () => { window.location.href = presented.action!.href! } }
                : {}),
            },
          }
        : {}),
    });
    clearError();
  }, [error, clearError]);

  // Capture one analytics event when a generation finishes successfully. The
  // metadata is written by the server's messageMetadata callback; its shape
  // isn't part of the SDK's types.
  const prevStatusRef = useRef(status);
  useEffect(() => {
    if (prevStatusRef.current === "streaming" && status === "ready") {
      const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
      const meta = lastAssistant?.metadata as
        | { model?: string; usage?: Record<string, number>; durationSec?: number; status?: number }
        | undefined;
      if (lastAssistant && meta?.model && meta?.usage) {
        trackGeneration({
          $ai_model: meta.model,
          $ai_input_tokens: meta.usage.promptTokens ?? 0,
          $ai_output_tokens: meta.usage.completionTokens ?? 0,
          $ai_latency: meta.durationSec ?? 0,
          $ai_http_status: meta.status ?? 200,
        });
      }
    }
    prevStatusRef.current = status;
  }, [status, messages]);

  // ── Message cache for instant thread switches ─────────────────────────────
  useEffect(() => {
    if (currentId && messages.length > 0) {
      import("#/lib/message-cache").then(({ cacheThread }) => {
        cacheThread(currentId, messages, currentMetadata);
      });
    }
  }, [messages, currentId, currentMetadata]);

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
    onBranch,
    branchingMsgId,
    user,
  };
}