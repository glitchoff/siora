/**
 * Pure presentation + interaction shell for a conversation: scrollable
 * virtualized message list, scroll-to-bottom button, composer input, and the
 * desktop outline. All generation state arrives via props from <ChatBox />.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import { Virtualizer } from "virtua";
import { useStickToBottom } from "use-stick-to-bottom";
import { Button } from "#/components/ui/button";
import { ChatInput } from "#/components/chat/chat-input";
import { ChatTitleBar } from "#/components/chat/chat-title-bar";
import { ChatOutline } from "#/components/chat/chat-outline";
import { useSettingsStore } from "#/lib/stores/settings";
import { useChatStore } from "#/lib/stores/chat";
import { evictOldestIfNeeded, inputCache } from "#/lib/message-cache";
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

export function ChatLayout({ controller }: { controller: ChatController }) {
  const { chatId, messages, sendMessage, status, regenerate, stop, isLoading, ttftByMessage, onBranch, branchingMsgId } =
    controller;

  const chatOutlineEnabled = useSettingsStore((s) => s.chatOutlineEnabled);

  const { scrollRef, contentRef, isAtBottom, scrollToBottom } = useStickToBottom({ initial: true });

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

  const [input, setInput] = useState(() => inputCache.get(chatId ?? "new") ?? "");

  useEffect(() => {
    setInput(inputCache.get(chatId ?? "new") ?? "");
  }, [chatId]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    inputCache.set(chatId ?? "new", input);
    evictOldestIfNeeded();
  }, [input, chatId]);

  const growTextarea = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`;
  }, []);

  useEffect(growTextarea, [input, growTextarea]);

  const isRunning = status === "submitted" || status === "streaming";

  const handleSend = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const text = input.trim();
      if (!text || isRunning || branchingMsgId) return;
      sendMessage({ text });
      setInput("");
      requestAnimationFrame(growTextarea);
    },
    [input, isRunning, sendMessage, growTextarea, branchingMsgId],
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
  // The new-chat screen parks the composed text in the store as pendingMessage.
  // Once this chat surface is fully mounted, seed the composer and send through
  // the exact same sendMessage the input box uses — so the message appears as
  // the first user message and is POSTed to /api/chat. Runs exactly once per
  // mounted thread via a ref.
  const sentPendingRef = useRef(false);
  useEffect(() => {
    if (sentPendingRef.current) return;
    const pending = useChatStore.getState().pendingMessage;
    if (!pending?.text) return;
    if (isRunning || branchingMsgId) return;
    sentPendingRef.current = true;
    setInput(pending.text);
    // Wait a tick so the input is reflected in state before sending, exactly
    // like the composer's handleSend path.
    requestAnimationFrame(() => {
      sendMessage({ text: pending.text });
      setInput("");
      useChatStore.getState().setPendingMessage(null);
    });
  }, [sendMessage, isRunning, branchingMsgId, setInput]);

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="hidden md:block">
        <ChatTitleBar />
      </div>

      <div
        ref={scrollRef}
        aria-label="Messages"
        className="thin-scrollbar min-h-0 flex-1 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_1.5rem)]"
      >
        {isLoading ? (
          <ChatSkeleton />
        ) : uniqueMessages.length === 0 ? null : (
          <div
            key={chatId}
            ref={contentRef}
            className="mx-auto flex w-full max-w-3xl flex-col px-2 pt-3 md:px-4"
          >
            <Virtualizer>
              {uniqueMessages.map((message, index) => (
                <MessageItem
                  key={message.id ?? `msg-${index}`}
                  message={message}
                  isLastAssistant={message.id === lastAssistantMessageId}
                  isUser={message.role === "user"}
                  status={status}
                  isCopied={copiedMsgId === message.id}
                  ttftMs={ttftByMessage[message.id]}
                  onCopy={handleCopy}
                  regenerate={regenerate}
                  onBranch={onBranch}
                  isBranching={branchingMsgId === message.id}
                  branchingInProgress={!!branchingMsgId}
                />
              ))}
            </Virtualizer>
            <div className="h-6 shrink-0" />
          </div>
        )}
      </div>

      {!isAtBottom ? (
        <Button
          onClick={() => scrollToBottom()}
          aria-label="Scroll to bottom"
          size="icon"
          variant="outline"
          type="button"
          className="absolute bottom-28 left-1/2 z-10 size-7 -translate-x-1/2 rounded-full shadow-xs"
        >
          <ArrowDown className="size-3.5" />
        </Button>
      ) : null}

      <SelectionQuoteToolbar containerRef={scrollContainerRef} onQuote={handleQuoteSelection} />

      <div className="sticky bottom-0 z-20 shrink-0 bg-background/95 backdrop-blur-sm supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto w-full max-w-3xl px-4 pb-3 pt-1">
          <ChatInput
            ref={textareaRef}
            input={input}
            setInput={setInput}
            onSubmit={handleSend}
            status={isRunning ? status : "idle"}
            stop={stop}
            isLoading={isLoading || !!branchingMsgId}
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