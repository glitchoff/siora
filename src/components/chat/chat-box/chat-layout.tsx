/**
 * Pure presentation + interaction shell for a conversation: scrollable
 * virtualized message list, scroll-to-bottom button, composer input, and the
 * desktop outline. All generation state arrives via props from <ChatBox />.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import { Virtualizer } from "virtua";
import { useStickToBottom } from "use-stick-to-bottom";
import { Button } from "#/components/ui/button";
import { MessageHandoff } from "#/components/ai-elements/message";
import { ChatInput } from "#/components/chat/chat-input";
import { ChatOutline } from "#/components/chat/chat-outline";
import { CouncilModelPicker } from "#/components/chat/council-model-picker";
import { isCouncilMode } from "#/lib/modes/catalog";
import { useSettingsStore } from "#/lib/stores/settings";
import { useChatStore } from "#/lib/stores/chat";
import { useUploadStore } from "#/lib/stores/upload";
import { useIsMobile } from "#/hooks/use-mobile";
import { useKeyboardInset } from "#/lib/use-keyboard-inset";
import { useHapticMoment } from "#/lib/use-haptics";
import { useDraftStore } from "#/lib/stores/draft";
import { MessageItem } from "./message-item";
import { ChatSkeleton } from "./chat-skeleton";
import {
  useCopyMessage,
  useHashMessageScroll,
  useOutlineKeyboardNav,
  useOutlineTracking,
} from "./hooks";
import type { ChatController } from "./use-chat-controller";
import { SelectionQuoteToolbar } from "./selection-quote";
import { ElicitationCard } from "./elicitation-card";
import { SetupRow } from "#/components/ai-elements/setup-row";

export function ChatLayout({ controller }: { controller: ChatController }) {
  const { chatId, messages, sendMessage, status, regenerate, stop, isLoading, onBranch, branchingMsgId, activeElicitation, elicitationPosition, elicitationTotal, answerElicitation } =
    controller;

  const chatOutlineEnabled = useSettingsStore((s) => s.chatOutlineEnabled);
  const isMobile = useIsMobile();
  const haptic = useHapticMoment();
  const keyboardInset = useKeyboardInset();
  const currentMetadata = useChatStore((s) => s.currentMetadata);
  const selectedModeId = useChatStore((s) => s.selectedModeId);
  const councilActive = isCouncilMode(selectedModeId);

  const { scrollRef, contentRef, scrollToBottom } = useStickToBottom({ initial: true });

  // Reliability fallback: the stick-to-bottom hook's `isAtBottom` can stay
  // true, so track the real scroll position and show the button once the user
  // scrolls up from the bottom.
  const [showScrollButton, setShowScrollButton] = useState(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      setShowScrollButton(el.scrollHeight - el.scrollTop - el.clientHeight > 80);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener("scroll", onScroll);
  }, [scrollRef]);

  const uniqueMessages = useMemo(() => {
    const seen = new Set<string>();
    return messages.filter((msg) => (seen.has(msg.id) ? false : (seen.add(msg.id), true)));
  }, [messages]);

  const lastAssistantMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i].id;
    }
    return null;
  }, [messages]);

  const userMessageIds = useMemo(
    () => uniqueMessages.filter((m) => m.role === "user").map((m) => m.id),
    [uniqueMessages],
  );

  const [copiedMsgId, handleCopy] = useCopyMessage();

  useHashMessageScroll({
    enabled: !isLoading,
    hasMessages: uniqueMessages.length > 0,
    chatId,
  });

  const scrollContainerRef = scrollRef as unknown as React.RefObject<HTMLDivElement | null>;

  useOutlineTracking({ scrollRef: scrollContainerRef, userMessageIds });
  useOutlineKeyboardNav({ userMessageIds });

  const drafts = useDraftStore((s) => s.drafts);
  const setDraft = useDraftStore((s) => s.setDraft);
  const [input, setInput] = useState(() => drafts[chatId ?? "new"] ?? "");
  // Tracks the chatId the current `input` value was loaded for. Guards the
  // persist effect: on a thread switch the read effect (below) fires first,
  // and this ref is still the OLD chatId, so we don't clobber the new
  // thread's saved draft with the previous thread's text.
  const inputChatIdRef = useRef(chatId ?? "new");

  useEffect(() => {
    inputChatIdRef.current = chatId ?? "new";
    const next = drafts[chatId ?? "new"] ?? "";
    // Only write when it actually differs: `setInput` with the same string is a
    // no-op in React, but a state write here still pairs with the persist
    // effect below and can feed the draft loop.
    setInput((prev) => (prev === next ? prev : next));
  }, [chatId, drafts]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-focus the composer on every thread switch (and initial load) —
  // desktop only, so the mobile keyboard never pops. Keyed on chatId so a
  // switch to any thread (including /c/<uuid> loads) focuses the input.
  useEffect(() => {
    if (isMobile) return;
    const frame = requestAnimationFrame(() => {
      textareaRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [chatId, isMobile]);

  useEffect(() => {
    if (inputChatIdRef.current !== (chatId ?? "new")) return;
    setDraft(chatId ?? "new", input);
  }, [input, chatId, setDraft]);

  const growTextarea = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`;
  }, []);

  useEffect(growTextarea, [input, growTextarea]);

  const isRunning = status === "submitted" || status === "streaming";

  const { uploads, isUploading, whenSettled, processQueue, getFileParts, clearUploads } = useUploadStore();

  // Queued-send guard: while uploads are in flight, an early send press is held
  // until they settle, then ships text + all successfully-uploaded parts.
  const awaitingRef = useRef(false);
  const aliveRef = useRef(true);
  const [isAwaitingUploads, setIsAwaitingUploads] = useState(false);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const handleSend = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (awaitingRef.current) return;
      const text = input.trim();
      const fileParts = getFileParts();
      const isEmpty = !text && fileParts.length === 0;
      if (
        (isEmpty && !isUploading) ||
        status === "submitted" ||
        status === "streaming" ||
        isLoading ||
        branchingMsgId
      ) {
        return;
      }

      const doSend = (sendText: string, parts: ReturnType<typeof getFileParts>) => {
        const t = sendText.trim();
        if (!t && parts.length === 0) return;
        if (t && parts.length) {
          sendMessage({ text: t, files: parts });
        } else if (t) {
          sendMessage({ text: t });
        } else {
          sendMessage({ files: parts });
        }
        setInput("");
        clearUploads();
        requestAnimationFrame(growTextarea);
      };

      if (!isUploading) {
        doSend(text, fileParts);
        return;
      }

      // Queue the send behind the in-flight uploads.
      awaitingRef.current = true;
      setIsAwaitingUploads(true);
      try {
        await whenSettled();
      } finally {
        awaitingRef.current = false;
        setIsAwaitingUploads(false);
      }
      if (!aliveRef.current) return;

      const settled = useUploadStore.getState();
      const stillBusy = settled.uploads.some((u) => u.status === "uploading" || u.status === "pending");
      // A failed attachment keeps the message unsent so the user can retry it.
      if (stillBusy || settled.uploads.some((u) => u.status === "error")) return;
      // Re-read the draft — the user may have kept typing during the wait.
      doSend(input, settled.getFileParts());
    },
    [input, status, sendMessage, isLoading, isUploading, getFileParts, clearUploads, whenSettled, branchingMsgId, growTextarea],
  );

  const handleQuoteSelection = useCallback(
    (text: string) => {
      const quote = `"${text}"`;
      const base = input.trimEnd();
      setInput(base ? `${base}\n${quote}\n` : `${quote}\n`);
      requestAnimationFrame(() => {
        const ta = textareaRef.current;
        if (!ta) return;
        ta.focus();
        ta.style.height = "auto";
        ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`;
        ta.selectionStart = ta.selectionEnd = ta.value.length;
      });
    },
    [input, setInput],
  );

  // ── Pending first message (new chat → thread) ─────────────────────────────
  // The new-chat screen parks the composed text (+ queued uploads) in the store
  // as pendingMessage. Once this chat surface is fully mounted, ensure the
  // thread is persisted (uploads carry a thread FK), upload any queued files,
  // then send through the exact same sendMessage the input box uses — so the
  // message appears as the first user message and is POSTed to /api/chat.
  const pendingMessage = useChatStore((s) => s.pendingMessage);
  const sentPendingRef = useRef(false);
  const threadEnsuredRef = useRef(false);
  useEffect(() => {
    if (!pendingMessage) {
      sentPendingRef.current = false;
      threadEnsuredRef.current = false;
      return;
    }
    if (isRunning || branchingMsgId) return;

    // Pending uploads need a persisted thread first (FK on uploads.thread_id).
    const pendingUploads = uploads.filter((u) => u.status === "pending");
    if (pendingUploads.length > 0 && !threadEnsuredRef.current) {
      threadEnsuredRef.current = true;
      void (async () => {
        const state = useChatStore.getState();
        if (state.currentId) {
          await state.createThread(state.currentId, state.currentTitle || undefined);
        }
        processQueue();
      })();
      return;
    }

    // Wait out uploads; bail on errors so the user can see/fix them.
    if (isUploading || uploads.some((u) => u.status === "error")) return;
    if (uploads.length > 0 && !uploads.every((u) => u.status === "done")) return;

    if (!sentPendingRef.current) {
      sentPendingRef.current = true;
      const files = getFileParts();
      const text = pendingMessage.text ?? "";
      if (!text && files.length === 0) {
        sentPendingRef.current = false;
        return;
      }
      setInput(text);
      // Wait a tick so the input is reflected in state before sending, exactly
      // like the composer's handleSend path.
      requestAnimationFrame(() => {
        if (text && files.length) {
          sendMessage({ text, files });
        } else if (text) {
          sendMessage({ text });
        } else {
          sendMessage({ files });
        }
        setInput("");
        useChatStore.getState().setPendingMessage(null);
        clearUploads();
      });
    }
  }, [pendingMessage, isRunning, branchingMsgId, uploads, isUploading, processQueue, getFileParts, sendMessage, setInput, clearUploads]);

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        aria-label="Messages"
        className="thin-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y [mask-image:linear-gradient(to_bottom,transparent,black_1.5rem)] [scrollbar-gutter:stable]"
      >
        {isLoading ? (
          <ChatSkeleton />
        ) : uniqueMessages.length === 0 ? null : (
          <div
            key={chatId}
            ref={contentRef}
            className="mx-auto flex w-full max-w-3xl flex-col px-4 pt-3 sm:px-6 md:px-8 [--chat-gutter:1rem]"
          >
            <Virtualizer>
              {uniqueMessages.map((message, index) => {
                // Agent handoff: when this message's agent differs from the
                // previous agent, show a "From → To" divider directly above
                // the message it's associated with. Old messages may lack
                // per-message metadata, so fall back to the thread's stored
                // modeId (the agent the thread was using before).
                const toMode = (message.metadata as { modeId?: string } | null)?.modeId ?? null;
                const prevRaw = index > 0
                  ? ((uniqueMessages[index - 1].metadata as { modeId?: string } | null)?.modeId ?? null)
                  : null;
                const threadMode = (currentMetadata as { modeId?: string } | null)?.modeId ?? null;
                const prevMode = prevRaw ?? threadMode;
                const showHandoff = toMode != null && prevMode != null && toMode !== prevMode;
                return (
                  <Fragment key={message.id ?? `msg-${index}`}>
                    {showHandoff && <MessageHandoff fromModeId={prevMode} toModeId={toMode} />}
                    <MessageItem
                      message={message}
                      isLastAssistant={message.id === lastAssistantMessageId}
                      isUser={message.role === "user"}
                      status={status}
                      isCopied={copiedMsgId === message.id}
                      onCopy={handleCopy}
                      regenerate={regenerate}
                      onBranch={onBranch}
                      isBranching={branchingMsgId === message.id}
                      branchingInProgress={!!branchingMsgId}
                    />
                  </Fragment>
                );
              })}
            </Virtualizer>
            {/* Sandbox provisioning happens before the model's first tool call, so
                it has no tool part to live in and no draft assistant message yet.
                It renders at the list level for that reason: inside `MessageItem`
                it would only appear once the message exists — i.e. after setup had
                already finished. `SetupRow` returns null when nothing is setting up. */}
            <SetupRow />
            {activeElicitation && (
              <div className="mt-3">
                <ElicitationCard
                  active={activeElicitation}
                  position={elicitationPosition}
                  total={elicitationTotal}
                  onAnswer={answerElicitation}
                />
              </div>
            )}
            <div className="h-6 shrink-0" />
          </div>
        )}
      </div>

      {showScrollButton ? (
        <Button
          onClick={() => {
            haptic('tap')
            scrollToBottom()
          }}
          aria-label="Scroll to bottom"
          size="icon"
          variant="outline"
          type="button"
          className="tap-44 absolute bottom-28 left-1/2 z-10 size-7 -translate-x-1/2 rounded-full shadow-xs"
        >
          <ArrowDown className="size-3.5" />
        </Button>
      ) : null}

      {/* Council picker: floats above the composer, beside the scroll button,
          and hides while the user has scrolled up — the same condition that
          reveals the scroll button. It is a "you are at the bottom, here is
          the council" affordance, not a permanent overlay. It also disappears
          while a reply streams: the members are fixed once the turn starts. */}
      {councilActive && !isRunning && !showScrollButton ? (
        <div className="absolute bottom-28 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2">
          <CouncilModelPicker floating />
        </div>
      ) : null}

      <SelectionQuoteToolbar containerRef={scrollContainerRef} onQuote={handleQuoteSelection} />

      <div
        className="sticky bottom-0 z-20 shrink-0 bg-background/95 backdrop-blur-sm supports-[backdrop-filter]:bg-background/80"
        // Lifts the composer above the on-screen keyboard (dvh does not track it
        // on iOS). Zero on desktop, so nothing changes there.
        style={keyboardInset ? { paddingBottom: keyboardInset } : undefined}
      >
        {/* Same width and gutters as the transcript column above, so the
            composer card lines up with the messages on every breakpoint. The
            horizontal safe-area minimum is the transcript gutter, not a second
            padding — otherwise the composer sits ~8px further in on phones. */}
        <div className="safe-b safe-x mx-auto w-full max-w-3xl px-4 pt-1 pb-3 sm:px-6 md:px-8 [--safe-min:var(--chat-gutter,1rem)]">
          <ChatInput
            ref={textareaRef}
            input={input}
            setInput={setInput}
            onSubmit={handleSend}
            status={isRunning ? status : "idle"}
            stop={stop}
            isLoading={isLoading || !!branchingMsgId}
            isAwaitingUploads={isAwaitingUploads}
          />
        </div>
      </div>

      {chatOutlineEnabled && (
        <div className="hidden md:block">
          <ChatOutline messages={uniqueMessages} />
        </div>
      )}
    </div>
  );
}