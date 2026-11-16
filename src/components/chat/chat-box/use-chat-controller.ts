"use client";

/**
 * The brain of the chat UI — fully hand-rolled, low level.
 *
 * No AI SDK chat state, no resumable-stream machinery. The controller owns:
 *
 * - message state (the zustand chat store is the single source of truth)
 * - sending (optimistic user message → POST /api/chat → WS stream)
 * - reconnecting after reload/navigation (last persisted message is a user
 *   message → just open the WS; the DO replays its buffered chunks from
 *   frame 0 and continues live — the same code path as sending)
 * - explicit stop, regenerate, error surfacing, PostHog telemetry
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { UIMessage } from "ai";
import { toast } from "sonner";
import { useUserStore } from "#/lib/use-user";
import { useChatStore } from "#/lib/stores/chat";
import { useTaskStore } from "#/lib/stores/tasks";
import { useSetupStore } from "#/lib/stores/setup";
import { getPosthog } from "#/lib/posthog";
import { parseApiError, presentApiError } from "#/lib/api-errors";
import { connectChatStream, type ChatStreamStatus, type StreamHandle } from "#/lib/chat/stream-client.ts";
import { readGuestStream } from "#/lib/chat/guest-stream.ts";
import { fetchThreadPayload } from "#/lib/chat-api";
import { isCouncilMode } from "#/lib/modes/catalog";
import type { ElicitationRequest } from "@ai-sdk/mcp";

export type ChatController = ReturnType<typeof useChatController>;

/** An MCP elicitation request surfaced to the browser for an answer. */
export interface ActiveElicitation {
  id: string;
  request: ElicitationRequest;
}

/** Fires a PostHog `$ai_generation` event; never throws into React. */
function trackGeneration(payload: Record<string, unknown>) {
  try {
    void getPosthog().then((posthog) => posthog.capture("$ai_generation", payload));
  } catch (err) {
    console.error("Failed to capture PostHog LLM event:", err);
  }
}

export function useChatController() {
  const user = useUserStore((s) => s.user);
  const currentId = useChatStore((s) => s.currentId);
  const currentMessages = useChatStore((s) => s.currentMessages);
  const currentMetadata = useChatStore((s) => s.currentMetadata);
  const isThreadLoading = useChatStore((s) => s.isThreadLoading);

  const [status, setStatus] = useState<ChatStreamStatus>("ready");
  const [error, setError] = useState<string | null>(null);
  // Sequential MCP elicitations — parallel tool calls each elicit, but they are
  // shown ONE card at a time, labelled `N / x`. `pendingElicitations` is the
  // queue (the active card is always the head). `elicitationTotal` is the batch
  // size; `elicitationDone` counts answered cards so the header reads 1/x, 2/x…
  // Answering the active card pops it and reveals the next.
  const [pendingElicitations, setPendingElicitations] = useState<ActiveElicitation[]>([]);
  const [elicitationTotal, setElicitationTotal] = useState(0);
  const [elicitationDone, setElicitationDone] = useState(0);

  const streamRef = useRef<StreamHandle | null>(null);
  const isManuallyStoppingRef = useRef(false);

  // ── Store helpers ────────────────────────────────────────────────────────
  const updateMessages = useCallback((updater: (prev: UIMessage[]) => UIMessage[]) => {
    const s = useChatStore.getState();
    s.setCurrentMessages(updater(s.currentMessages));
  }, []);

  /** Replaces (or appends) the streamed assistant message by id. */
  const upsertAssistant = useCallback(
    (message: UIMessage) => {
      updateMessages((prev) => {
        const idx = prev.findIndex(
          (m) => m.id === message.id || (m.role === "assistant" && m.id.startsWith("draft-")),
        );
        if (idx === -1) return [...prev, message];
        const next = [...prev];
        next[idx] = message;
        return next;
      });
    },
    [updateMessages],
  );

  // ── Stream lifecycle ─────────────────────────────────────────────────────
  // ONE persistent listener socket per mounted thread ("listener"). It serves
  // every role: first-send delivery, reconnect-after-reload (the DO replays
  // its buffered chunks from frame 0), and sequential sends from the same
  // client. The DO closes every socket when a generation settles, so this
  // listener does NOT pin the DO awake — the DO hibernates between
  // generations; the resume effect reattaches a fresh listener when the
  // thread is settled again. This is what makes the "second message gets
  // nothing" bug impossible: a fresh send reuses the live listener instead of
  // racing a new socket against a stale half-open one.
  const closeStream = useCallback(() => {
    streamRef.current?.close();
    streamRef.current = null;
  }, []);

  const ensureStream = useCallback(
    (threadId: string, opts?: { replay?: boolean }) => {
      // Reuse the live listener if it's still usable (open or connecting). A
      // fresh send MUST attach to this socket, not replace it — replacing it
      // mid-generation is what made the second message receive nothing.
      if (streamRef.current?.isOpen()) return;
      streamRef.current?.close();
      console.debug("[stream] connecting", { threadId, replay: opts?.replay ?? false });
      streamRef.current = connectChatStream(
        threadId,
        {
        onMessage: (message) => {
          if (useChatStore.getState().currentId !== threadId) {
            // User switched threads: drop the local view; the DO keeps
            // generating server-side and a later visit replays it.
            closeStream();
            return;
          }
          setStatus((prev) => (prev === "streaming" ? prev : "streaming"));
          // The setup row lives only until the run produces real output.
          // Drop it on the first text delta or tool call so it hands off to
          // the actual content. Guarded so an idle listener never writes.
          if (useSetupStore.getState().setup !== null) {
            const started = message.parts.some((part) =>
              part.type === "text" || part.type === "reasoning"
                ? Boolean(part.text)
                : part.type === "dynamic-tool" || part.type.startsWith("tool-"),
            );
            if (started) useSetupStore.getState().clear();
          }
          upsertAssistant(message);
        },
        onTitle: (title) => {
          // No `currentId` guard: the sidebar row is keyed by threadId and must
          // be renamed even if the user already moved on. `updateThreadTitleLocally`
          // guards the header itself (it only applies when currentId === id).
          useChatStore.getState().updateThreadTitleLocally(threadId, title)
        },
        onDone: () => {
          console.debug("[stream] done", { threadId });
          // The DO closed this socket on settle ("Generation finished"). Don't
          // null the ref here — a fresh send may still hold it. The resume
          // effect reattaches a listener now that the thread is settled.
          streamRef.current = null;
          if (useChatStore.getState().currentId === threadId) {
            setStatus("ready");
            setPendingElicitations([]);
            setElicitationTotal(0);
            setElicitationDone(0);
          }
        },
        onError: (err) => {
          console.error("[stream] failed", { threadId, err });
          streamRef.current = null;
          if (useChatStore.getState().currentId === threadId) {
            setStatus("error");
            setError(err);
            setPendingElicitations([]);
            setElicitationTotal(0);
            setElicitationDone(0);
          }
        },
        onElicitation: (id, request) => {
          if (useChatStore.getState().currentId !== threadId) return;
          // Queue by id so parallel tool calls don't clobber each other.
          setPendingElicitations((prev) => {
            if (prev.some((e) => e.id === id)) return prev;
            setElicitationTotal((t) => t + 1);
            return [...prev, { id, request }];
          });
        },
        onElicitationClose: (id) => {
          if (useChatStore.getState().currentId !== threadId) return;
          // Server cancelled a pending elicitation (timeout/abort) — drop it;
          // if it was already answered, it doesn't move the position counter.
          setPendingElicitations((prev) => {
            const idx = prev.findIndex((e) => e.id === id);
            if (idx === -1) return prev;
            return prev.filter((e) => e.id !== id);
          });
        },
        onTask: (task) => {
          // No `currentId` guard on the store write: the task belongs to this
          // thread, and the card reads by taskId. Switching back must not lose
          // a transition that landed while the user was elsewhere.
          useTaskStore.getState().apply(task);
        },
        onSetup: (data) => {
          useSetupStore.getState().apply(data);
        },
        // Replay came back empty: the generation finished and the DO
        // reclaimed its storage — pull the persisted assistant from the DB.
        onEmptyReplay: () => {
          if (useChatStore.getState().currentId !== threadId) return;
          console.debug("[stream] empty replay — reloading thread from DB");
          void fetchThreadPayload(threadId).then((data) => {
            if (data && data !== "not_found") {
              const s = useChatStore.getState();
              if (s.currentId !== threadId) return;
              const msgs = data.messages ?? [];
              if (msgs.length > 0) s.setCurrentMessages(msgs);
              if (data.title) s.setCurrentTitle(data.title);
            }
          }).catch(() => {});
        },
      },
        opts,
      );
    },
    [closeStream, upsertAssistant],
  );

  // Persistent listener: keep a socket attached to the mounted thread whenever
// it is settled (not streaming). The DO closes every socket once a generation
// settles, so after each generation completes this reattaches a fresh listener
// ready for the next send — a fresh send then reuses it instead of opening a
// new socket (the "second message gets nothing" fix). If the last message is
// still a user message (a reload mid-generation), it connects with replay so
// the DO replays the buffered reply from frame 0.
//
// This must NOT fight a normal fresh send. On a send, `sendMessage` already
// opened/reused the listener via `ensureStream` before status flips to
// "submitted"; this effect bails on `status !== "ready"`, so it never opens a
// second socket against a live generation.
useEffect(() => {
  if (!currentId || !user?.id || user.anon) return;
  if (isThreadLoading) return;
  if (status !== "ready") return;
  const msgs = useChatStore.getState().currentMessages;
  if (msgs.length === 0) return;
  if (isManuallyStoppingRef.current) {
    isManuallyStoppingRef.current = false;
    return;
  }
  const lastRole = msgs[msgs.length - 1]?.role;
  ensureStream(currentId, { replay: lastRole === "user" });
}, [currentId, user?.id, user?.anon, isThreadLoading, status, ensureStream]);

  // Close the stream when the thread changes or the component unmounts.
  useEffect(() => closeStream, [closeStream]);

  // ── Sending ───────────────────────────────────────────────────────────────
  const sendMessage = useCallback(
    async (opts: { text?: string; files?: UIMessage["parts"] }) => {
      const s = useChatStore.getState();
      const threadId = s.currentId;
      if (!threadId) return;
      if (status === "submitted" || status === "streaming") return;

      const fileParts = (opts.files ?? []) as UIMessage["parts"];
      const text = (opts.text ?? "").trim();
      if (!text && fileParts.length === 0) return;

      // Stamp the agent + model locally too, so the handoff divider shows
      // immediately on send — not only after a reload (the server persists
      // the same metadata).
      const sendModeId = useChatStore.getState().selectedModeId;
      const sendModelSlug = useChatStore.getState().selectedModelSlug;
      const userMessage: UIMessage = {
        id: crypto.randomUUID(),
        role: "user",
        parts: [...fileParts, ...(text ? [{ type: "text", text } as UIMessage["parts"][number]] : [])],
        metadata: {
          ...(sendModeId ? { modeId: sendModeId } : {}),
          ...(sendModelSlug ? { model: sendModelSlug } : {}),
        },
      } as UIMessage;

      const isNew = s.currentMessages.length === 0;
      s.setCurrentMessages([...s.currentMessages, userMessage]);
      setStatus("submitted");

      const { selectedModelSlug, selectedReasoning, currentTitle } = useChatStore.getState();
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

      if (isNew && !user?.anon) {
        s.addThreadToList({
          id: threadId,
          title: currentTitle || "New Chat",
          pinned: false,
          updatedAt: new Date().toISOString(),
        });
      }

      // Attach the socket BEFORE the POST: the listener is guaranteed to be
      // in the DO's getWebSockets() when the generation's first chunk
      // broadcasts. Connecting after the POST races the generation and can
      // miss every chunk (the "second message gets nothing" bug).
      //
      // Guests have no socket at all — their reply comes back on the POST
      // response (see `#/lib/chat/guest-stream`).
      if (!user?.anon) ensureStream(threadId);
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: userMessage,
            modelSlug: selectedModelSlug,
            threadId,
            timezone: tz,
            modeId: useChatStore.getState().selectedModeId,
            ...(isCouncilMode(useChatStore.getState().selectedModeId) &&
            useChatStore.getState().councilModels.length > 0
              ? { councilModels: useChatStore.getState().councilModels }
              : {}),
            ...(selectedReasoning ? { reasoning: selectedReasoning } : {}),
            ...(isNew ? { isNew: true, title: currentTitle } : {}),
          }),
        });

        // A guest streams from the response body. `readGuestStream` handles a
        // non-OK status itself, so this returns before the shared checks below.
        if (user?.anon) {
          setStatus("streaming");
          await readGuestStream(res, {
            onMessage: (message) => {
              if (useChatStore.getState().currentId !== threadId) return;
              upsertAssistant(message);
            },
            onDone: () => {
              if (useChatStore.getState().currentId !== threadId) return;
              setStatus("ready");
            },
            onError: (err) => {
              if (useChatStore.getState().currentId !== threadId) return;
              setStatus("error");
              setError(err);
            },
          });
          return;
        }

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          // A 409 means this thread is already generating (double send, retry,
          // another tab). The socket opened before the POST never received a
          // `start` frame, so leaving it attached strands the next send —
          // `ensureStream` would reuse a socket with no stream on it.
          throw new Error(
            res.status === 409
              ? "A reply is already being generated in this thread."
              : errBody.error ?? "Failed to start generation",
          );
        }
      } catch (err) {
        console.error("[chat] send failed", err);
        // Nothing was started: drop the pre-POST socket so the next send opens
        // a clean one (TICKET-095).
        closeStream();
        setStatus("error");
        setError(err instanceof Error ? err.message : "Failed to start generation");
      }
    },
    [status, ensureStream, closeStream, user?.anon, upsertAssistant],
  );

  // ── Regenerate ────────────────────────────────────────────────────────────
  // Drops trailing assistant messages and re-runs the last user message.
  const regenerate = useCallback(
    async (_opts?: { messageId?: string }) => {
      const s = useChatStore.getState();
      const threadId = s.currentId;
      if (!threadId || status === "submitted" || status === "streaming") return;

      const msgs = s.currentMessages;
      let cut = msgs.length;
      while (cut > 0 && msgs[cut - 1].role === "assistant") cut--;
      const lastUser = msgs[cut - 1];
      if (!lastUser || lastUser.role !== "user") return;

      s.setCurrentMessages(msgs.slice(0, cut));
      setStatus("submitted");

      const { selectedModelSlug, selectedReasoning } = useChatStore.getState();
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

      // Attach the socket BEFORE the POST — same race as sendMessage. Guests
      // have no socket; their reply streams from the response.
      if (!user?.anon) ensureStream(threadId);
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: lastUser,
            modelSlug: selectedModelSlug,
            threadId,
            timezone: tz,
            modeId: useChatStore.getState().selectedModeId,
            ...(isCouncilMode(useChatStore.getState().selectedModeId) &&
            useChatStore.getState().councilModels.length > 0
              ? { councilModels: useChatStore.getState().councilModels }
              : {}),
            ...(selectedReasoning ? { reasoning: selectedReasoning } : {}),
          }),
        });

        if (user?.anon) {
          setStatus("streaming");
          await readGuestStream(res, {
            onMessage: (message) => {
              if (useChatStore.getState().currentId !== threadId) return;
              upsertAssistant(message);
            },
            onDone: () => {
              if (useChatStore.getState().currentId !== threadId) return;
              setStatus("ready");
            },
            onError: (err) => {
              if (useChatStore.getState().currentId !== threadId) return;
              setStatus("error");
              setError(err);
            },
          });
          return;
        }

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            res.status === 409
              ? "A reply is already being generated in this thread."
              : errBody.error ?? "Failed to start generation",
          );
        }
      } catch (err) {
        console.error("[chat] regenerate failed", err);
        // Same cleanup as sendMessage: a socket that never started a stream
        // must not be reused by the next attempt (TICKET-095).
        closeStream();
        setStatus("error");
        setError(err instanceof Error ? err.message : "Failed to start generation");
      }
    },
    [status, ensureStream, closeStream, user?.anon, upsertAssistant],
  );

  // ── Error surface ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!error) return;
    const parsed = parseApiError(error);
    const presented = presentApiError(parsed?.code);
    const msg = presented.description
      ? `${presented.title} ${parsed?.error ?? ""}`.trim()
      : presented.title;

    // Low-balance: the DO aborts a step it can't afford and broadcasts
    // "Insufficient credits: …". Present it as a top-up prompt with a clear
    // action, instead of the generic "Something went wrong".
    const isLowBalance =
      parsed?.error?.toLowerCase().includes("credits") ??
      (error as string)?.toLowerCase().includes("insufficient");

    trackGeneration({
      $ai_model: useChatStore.getState().selectedModelSlug || "unknown",
      $ai_input_tokens: 0,
      $ai_output_tokens: 0,
      $ai_latency: 0,
      $ai_http_status: msg.includes("402") || msg.includes("credits") ? 402 : 500,
    });

    if (isLowBalance) {
      toast.error("Not enough credits", {
        description: "Top up to keep chatting — 150 credits = $1.",
        action: {
          label: "Top up",
          onClick: () => {
            window.location.href = "/pricing";
          },
        },
      });
      setError(null);
      setStatus("ready");
      return;
    }

    const action = presented.action;
    toast.error(presented.title, {
      description: presented.description ?? parsed?.error,
      ...(action
        ? {
            action: {
              label: action.label,
              onClick: () => {
                if (action.href) window.location.href = action.href;
              },
            },
          }
        : {}),
    });
    setError(null);
    setStatus("ready");
  }, [error]);

  // Capture one analytics event when a generation finishes successfully.
  const prevStatusRef = useRef(status);
  useEffect(() => {
    if (prevStatusRef.current === "streaming" && status === "ready") {
      const lastAssistant = [...useChatStore.getState().currentMessages]
        .reverse()
        .find((m) => m.role === "assistant");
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
  }, [status, currentMessages]);

  // ── MCP elicitation answers ───────────────────────────────────────────────
  // Answering sends the response and removes the ACTIVE card (the head of the
  // queue), bumping the position counter so the next card reads 2/x, 3/x…
  const answerElicitation = useCallback(
    (id: string, action: "accept" | "decline" | "cancel", content?: Record<string, unknown>) => {
      streamRef.current?.sendElicitation(id, action, content);
      setPendingElicitations((prev) => prev.filter((e) => e.id !== id));
      setElicitationDone((d) => d + 1);
    },
    [],
  );

  // ── Explicit stop ────────────────────────────────────────────────────────
  const handleStop = useCallback(() => {
    isManuallyStoppingRef.current = true;
    const threadId = useChatStore.getState().currentId;
    closeStream();
    if (threadId) {
      void fetch(`/api/chat/${threadId}/stop`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }).catch(() => {});
    }
    setStatus("ready");
    setPendingElicitations([]);
    setElicitationTotal(0);
    setElicitationDone(0);
  }, [closeStream]);

  // ── Message cache for instant thread switches ────────────────────────────
  useEffect(() => {
    if (currentId && currentMessages.length > 0) {
      import("#/lib/message-cache").then(({ cacheThread }) => {
        cacheThread(currentId, currentMessages, currentMetadata);
      });
    }
  }, [currentMessages, currentId, currentMetadata]);

  // ── Branch ───────────────────────────────────────────────────────────────
  const branchThread = useChatStore((s) => s.branchThread);
  const branchingMsgId = useChatStore((s) => s.branchingMsgId);

  const onBranch = useCallback((messageId: string) => {
    void branchThread(messageId);
  }, [branchThread]);

  return {
    chatId: currentId ?? "",
    messages: currentMessages,
    sendMessage,
    status,
    regenerate,
    stop: handleStop,
    isLoading: isThreadLoading,
    onBranch,
    branchingMsgId,
    user,
    activeElicitation: pendingElicitations[0] ?? null,
    elicitationPosition: elicitationDone + 1,
    elicitationTotal,
    answerElicitation,
  };
}
