/**
 * Self-contained behaviors for the chat layout: clipboard copy, deep-link
 * scrolling, and outline (table-of-contents) active-dot tracking.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useChatStore } from "#/lib/stores/chat";

/** Clipboard copy with per-message "copied" flash state. */
export function useCopyMessage(): [string | null, (messageId: string, text: string) => Promise<void>] {
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const handleCopy = useCallback(async (messageId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(messageId);
      toast.success("Message copied!");
      setTimeout(() => setCopiedMsgId(null), 2000);
    } catch {
      toast.error("Failed to copy message.");
    }
  }, []);

  return [copiedMsgId, handleCopy];
}

/**
 * Scrolls to and briefly highlights the message referenced by the URL hash
 * (`#msg-<id>`), e.g. when arriving from a branch-origin link.
 */
export function useHashMessageScroll({
  enabled,
  hasMessages,
  chatId,
}: {
  enabled: boolean;
  hasMessages: boolean;
  chatId: string;
}) {
  useEffect(() => {
    if (!enabled || !hasMessages) return;

    const hash = window.location.hash;
    if (!hash.startsWith("#msg-")) return;

    const msgId = hash.replace("#msg-", "");
    const timer = setTimeout(() => {
      const element = document.getElementById(`msg-${msgId}`);
      if (!element) return;
      element.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 500);
    return () => clearTimeout(timer);
  }, [enabled, hasMessages, chatId]);
}

/**
 * Alt+ArrowUp / Alt+ArrowDown jump to the previous/next user turn.
 */
export function useOutlineKeyboardNav({ userMessageIds }: { userMessageIds: string[] }) {
  useEffect(() => {
    if (userMessageIds.length === 0) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || !e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const down = e.key === "ArrowDown";
      if (!down && e.key !== "ArrowUp") return;
      e.preventDefault();

      const activeId = useChatStore.getState().activeOutlineMsgId;
      let idx = activeId ? userMessageIds.indexOf(activeId) : -1;
      if (idx === -1) idx = down ? -1 : userMessageIds.length;
      const nextId = userMessageIds[Math.max(0, Math.min(userMessageIds.length - 1, idx + (down ? 1 : -1)))];
      if (!nextId || nextId === activeId) return;

      const el = document.getElementById(`msg-${nextId}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [userMessageIds]);
}

/**
 * Tracks which user message is vertically closest to the viewport center and
 * mirrors it into the chat store so ChatOutline can highlight the active dot.
 */
export function useOutlineTracking({
  scrollRef,
  userMessageIds,
}: {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  userMessageIds: string[];
}) {
  const setActiveOutlineMsgId = useChatStore((s) => s.setActiveOutlineMsgId);
  const activeOutlineMsgId = useChatStore((s) => s.activeOutlineMsgId);
  const activeIdRef = useRef(activeOutlineMsgId);
  useEffect(() => {
    activeIdRef.current = activeOutlineMsgId;
  }, [activeOutlineMsgId]);

  useEffect(() => {
    if (userMessageIds.length < 2) {
      setActiveOutlineMsgId(null);
      return;
    }
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;

    const computeActive = () => {
      const rect = scrollEl.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      let bestId: string | null = null;
      let bestDist = Infinity;
      for (const id of userMessageIds) {
        const el = document.getElementById(`msg-${id}`);
        if (!el) continue;
        const er = el.getBoundingClientRect();
        const dist = Math.abs(er.top + er.height / 2 - center);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = id;
        }
      }
      if (bestId && bestId !== activeIdRef.current) {
        activeIdRef.current = bestId;
        setActiveOutlineMsgId(bestId);
      }
    };

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        computeActive();
        ticking = false;
      });
    };

    scrollEl.addEventListener("scroll", onScroll, { passive: true });
    computeActive();
    return () => scrollEl.removeEventListener("scroll", onScroll);
  }, [userMessageIds, scrollRef, setActiveOutlineMsgId]);
}