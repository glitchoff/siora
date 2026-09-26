"use client";

import { useCallback, useState, useRef, useEffect } from "react";
import { useChatStore } from "#/lib/stores/chat";
import { goToThread } from "#/lib/router";
import { useUserStore } from "#/lib/use-user";
import { ChatInput } from "#/components/chat/chat-input";
import { Greeting } from "#/components/chat/greeting";

export function NewChat() {
  const user = useUserStore((s) => s.user);
  const isCreatingThread = useChatStore((s) => s.isCreatingThread);

  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Draft persistence — typed text survives hydration swaps, remounts, and
  // reloads. A deep-linked ?q= wins over the saved draft.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const q = new URLSearchParams(window.location.search).get("q")?.trim();
        if (q) {
          setInput(q);
          localStorage.removeItem("siora-newchat-draft");
          window.history.replaceState({}, "", window.location.pathname);
          return;
        }
        const saved = localStorage.getItem("siora-newchat-draft");
        if (saved) setInput(saved);
      } catch { /* storage unavailable */ }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    try {
      if (input) localStorage.setItem("siora-newchat-draft", input);
      else localStorage.removeItem("siora-newchat-draft");
    } catch { /* storage unavailable */ }
  }, [input]);

  // Desktop only — auto-focus would pop the on-screen keyboard on mobile.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const focus = () => textareaRef.current?.focus({ preventScroll: true });
    focus();
    const frame = requestAnimationFrame(focus);
    const onVisible = () => {
      if (document.visibilityState === "visible") focus();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, []);

  // Desktop-only: "/" anywhere on the page refocuses the composer.
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia("(pointer: coarse)").matches) return;

    const isTypingTarget = (el: EventTarget | null) =>
      !!(el as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable='true']");

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (isTypingTarget(e.target)) return;
      if (document.querySelector("[role='dialog']")) return;
      e.preventDefault();
      textareaRef.current?.focus();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const createAndSwitch = useCallback(
    (text: string) => {
      if (isCreatingThread) return;
      const promptText = text.trim() || "Uploaded image";
      const id = crypto.randomUUID();
      const title = promptText.length > 50 ? promptText.substring(0, 47) + "..." : promptText;
      goToThread({ threadId: id, title, pendingMessage: { text } });
    },
    [isCreatingThread],
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const text = input.trim();
      if (!text) return;
      // Clear synchronously before navigation unmounts us — otherwise the
      // draft-save effect never runs and the old text is restored next visit.
      setInput("");
      try {
        localStorage.removeItem("siora-newchat-draft");
      } catch { /* storage unavailable */ }
      await createAndSwitch(text);
    },
    [input, createAndSwitch],
  );

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-background">
      <div className="fixed inset-0 pointer-events-none" aria-hidden>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,oklch(var(--primary)/0.08),transparent_55%)]" />
      </div>
      <main className="relative z-10 flex flex-1 flex-col px-4 md:px-6 md:justify-center">
        <div className="w-full max-w-2xl mx-auto flex flex-1 md:flex-none flex-col items-center justify-center gap-5 text-center">
          <Greeting name={user?.name} />
        </div>

        <div className="order-3 md:order-2 w-full max-w-2xl mx-auto mt-auto md:mt-0 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-4 md:pt-5 md:pb-8">
          <ChatInput
            ref={textareaRef}
            input={input}
            setInput={setInput}
            onSubmit={handleSubmit}
            status="idle"
            stop={() => {}}
            isCreatingThread={isCreatingThread}
            autoFocus
          />
        </div>
      </main>
    </div>
  );
}