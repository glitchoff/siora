"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UIMessage } from "ai";
import { useFilePreviewStore } from "#/lib/stores/file-preview";
import { useChatStore } from "#/lib/stores/chat";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "#/components/ui/hover-card";
import { cn } from "#/lib/utils";

function getMessageText(message: UIMessage): string {
  const parts = message.parts as { type?: string; text?: string }[] | undefined;
  if (Array.isArray(parts)) {
    const text = parts
      .filter((p) => p.type === "text")
      .map((p) => p.text ?? "")
      .join(" ")
      .trim();
    if (text) return text;
  }
  const content = (message as UIMessage & { content?: unknown }).content;
  if (typeof content === "string") return content.trim();
  return "";
}

function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/^>\s+/gm, "")
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, "")
    .replace(/^\s*[-*_]{3,}\s*$/gm, "")
    .replace(/\|/g, " ")
    .replace(/\n{2,}/g, ". ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Far-right gutter rail showing every user message as a dot marker.
 * Hovering a dot opens a hover card: the user message compacted as a
 * heading, the adjacent assistant response below it.
 * The dot nearest the vertical center of the scroll viewport is highlighted
 * as "active".
 */
export function ChatOutline({ messages }: { messages: UIMessage[] }) {
  const sidebarOpen = useFilePreviewStore((s) => s.open);
  const activeId = useChatStore((s) => s.activeOutlineMsgId);
  const [openId, setOpenId] = useState<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);

  const clearTimers = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  const handleEnter = useCallback(
    (id: string) => {
      clearTimers();
      setOpenId(id);
    },
    [clearTimers],
  );

  const handleLeave = useCallback(() => {
    clearTimers();
    closeTimer.current = setTimeout(() => setOpenId(null), 400);
  }, [clearTimers]);

  useEffect(() => {
    if (!openId) return;
    const close = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-slot='hover-card-content'], [data-outline-trigger]")) {
        return;
      }
      clearTimers();
      setOpenId(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [openId, clearTimers]);

  const pairs = useMemo(() => {
    const result: { user: UIMessage; assistant?: UIMessage }[] = [];
    for (let i = 0; i < messages.length; i++) {
      if (messages[i].role !== "user") continue;
      let assistant: UIMessage | undefined;
      for (let j = i + 1; j < messages.length; j++) {
        if (messages[j].role === "assistant") {
          assistant = messages[j];
          break;
        }
        if (messages[j].role === "user") break;
      }
      result.push({ user: messages[i], assistant });
    }
    return result;
  }, [messages]);

  useEffect(() => {
    if (!activeId) return;
    const rail = railRef.current;
    const marker = rail?.querySelector<HTMLElement>(
      `[data-outline-id="${CSS.escape(activeId)}"]`,
    );
    marker?.scrollIntoView({ block: "nearest" });
  }, [activeId, pairs.length]);

  if (sidebarOpen || pairs.length < 2) return null;

  const scrollToMessage = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="pointer-events-none fixed right-2 top-1/2 z-20 flex max-h-[calc(100dvh-9rem)] -translate-y-1/2 flex-col items-end sm:right-3">
      <div
        ref={(node) => {
          railRef.current = node;
        }}
        className="pointer-events-auto flex max-h-[calc(100dvh-9rem)] min-h-0 flex-col items-end gap-2 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
      {pairs.map(({ user, assistant }) => {
        const userText = getMessageText(user);
        const assistantText = assistant ? stripMarkdown(getMessageText(assistant)) : "";
        const active = user.id === activeId;
        const open = openId === user.id;
        const hoverIdx = pairs.findIndex((p) => p.user.id === openId);
        const idx = pairs.findIndex((p) => p.user.id === user.id);
        const adjacent =
          !open && hoverIdx !== -1 && Math.abs(hoverIdx - idx) === 1;
        return (
          <HoverCard
            key={user.id}
            open={open}
            onOpenChange={(next) => {
              if (next) {
                clearTimers();
                setOpenId(user.id);
              }
            }}
          >
            <HoverCardTrigger
              render={
                <button
                  type="button"
                  data-outline-trigger=""
                  data-outline-id={user.id}
                  onClick={() => scrollToMessage(user.id)}
                  onPointerEnter={() => handleEnter(user.id)}
                  onPointerLeave={handleLeave}
                  onFocus={() => setOpenId(user.id)}
                  onBlur={handleLeave}
                  aria-label={`Jump to message ${idx + 1}`}
                  className={cn(
                    "group h-[2px] rounded-full transition-all duration-300 cursor-pointer shrink-0 relative",
                    "before:absolute before:-inset-y-2.5 before:-inset-x-1.5 before:content-['']",
                    open
                      ? "w-6 bg-gradient-to-l from-primary to-primary/30"
                      : adjacent
                        ? "w-4 bg-gradient-to-l from-foreground/40 to-foreground/5"
                        : active
                          ? "w-3 bg-primary"
                          : "w-3 bg-foreground/25 hover:bg-foreground/50",
                  )}
                />
              }
            />
            <HoverCardContent
              side="left"
              align="center"
              sideOffset={10}
              onPointerEnter={() => clearTimers()}
              onPointerLeave={handleLeave}
              className="w-80 max-w-[calc(100vw-4rem)] p-3"
            >
              <p
                className="truncate text-[15px] font-semibold leading-tight tracking-tight"
                title={userText}
              >
                {userText || "User message"}
              </p>
              {assistantText && (
                <>
                  <div className="mt-1.5 mb-1.5 h-px bg-border" />
                  <p className="line-clamp-2 font-mono text-[13px] leading-relaxed text-muted-foreground">
                    {assistantText}
                  </p>
                </>
              )}
            </HoverCardContent>
          </HoverCard>
        );
      })}
      </div>
    </div>
  );
}