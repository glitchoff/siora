"use client";

import { useCallback, useState, useRef, useEffect } from "react";
import { useChatStore } from "#/lib/stores/chat";
import { useUploadStore } from "#/lib/stores/upload";
import { goToThread } from "#/lib/router";
import { useUserStore } from "#/lib/use-user";
import { ChatInput } from "#/components/chat/chat-input";
import { Greeting } from "#/components/chat/greeting";
import { StarterAgents } from "#/components/chat/starter-agents";
import { RecentThreads } from "#/components/chat/recent-threads";
import {
  KeyboardShortcutsButton,
  KeyboardShortcutsDialog,
} from "#/components/keyboard-shortcuts-dialog";
import { useKeyboardShortcutsStore } from "#/lib/stores/keyboard-shortcuts";
import { useKeyboardInset } from "#/lib/use-keyboard-inset";

export function NewChat() {
  const user = useUserStore((s) => s.user);
  const isCreatingThread = useChatStore((s) => s.isCreatingThread);
  const keyboardInset = useKeyboardInset();

  const [input, setInput] = useState(() => {
    // Deep-linked ?q= wins; otherwise restore the saved draft synchronously so
    // the persist effect (below) never wipes it before it's read back.
    try {
      const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const q = params?.get("q")?.trim();
      if (q) {
        // Clear the deep-link param + saved draft; the query wins this visit.
        if (typeof window !== "undefined") window.history.replaceState({}, "", window.location.pathname);
        localStorage.removeItem("siora-newchat-draft");
        return q;
      }
      return localStorage.getItem("siora-newchat-draft") ?? "";
    } catch {
      return "";
    }
  });
  const textareaRef = useRef<HTMLTextAreaElement>(null);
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

  // Desktop-only: "?" anywhere on the page opens the keyboard shortcuts dialog.
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia("(pointer: coarse)").matches) return;

    const isTypingTarget = (el: EventTarget | null) =>
      !!(el as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable='true']");

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (isTypingTarget(e.target) || document.querySelector("[role='dialog']")) return;
      e.preventDefault();
      useKeyboardShortcutsStore.getState().open();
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
      // Files-only send is valid: queued uploads transfer to the new thread and
      // get attached there. Empty text + nothing to send must not create a thread.
      const hasSendableFiles = useUploadStore
        .getState()
        .uploads.some((u) => u.status !== "error");
      if (!text && !hasSendableFiles) return;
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
      <main className="safe-x relative z-10 flex flex-1 flex-col px-2 md:px-6 md:justify-center [--safe-min:0.5rem]">
        {/* The floating command pill is gone. It duplicated the composer's own
            toolbar (sources live behind `+` and the sources badge) and sat
            disconnected above the greeting with a gap around it. Its `⌘K` hint
            moved into the composer's rotating placeholder, where the `/` hint
            already was — the same place Scira advertises both. */}
        <KeyboardShortcutsButton className="absolute top-2.5 right-3 z-20 md:right-6" />
        <KeyboardShortcutsDialog />

        {/* One column, one axis, stacked top-down and top-weighted. Greeting,
            agent cards, recent chats, then the composer last — the same order
            Scira uses. Recents used to sit *below* the composer, which pulled the
            eye down into an empty bottom third; with nothing under the composer,
            the space below stops competing with the content. */}
        <div className="w-full max-w-2xl mx-auto flex flex-1 flex-col justify-center gap-6 md:gap-7 pb-16 md:pb-24">
          <div className="flex flex-col items-center gap-5 text-center">
            <Greeting name={user?.name} />
          </div>

          {/* Entry points: what this can actually do, one click each. Hidden
              once the user is already composing — they no longer need telling. */}
          {!input.trim() && <StarterAgents />}

          {/* A returning user sees their last few threads; a new one sees
              nothing at all, which is the honest state. */}
          {!input.trim() && <RecentThreads />}

          <div
            className="safe-b [--safe-min:0.5rem]"
            style={keyboardInset ? { paddingBottom: keyboardInset } : undefined}
          >
            <ChatInput
              ref={textareaRef}
              input={input}
              setInput={setInput}
              onSubmit={handleSubmit}
              status="idle"
              stop={() => {}}
              isCreatingThread={isCreatingThread}
              autoFocus
              placeholderTexts={[
                'Ask or search anything...',
                'Type / for commands',
                'Press ⌘K for everything',
              ]}
              // No thread exists yet on this screen, so files are queued as
              // "pending" and transferred to the new thread once it's created.
              autoUploadFiles={false}
            />
          </div>
        </div>
      </main>
    </div>
  );
}