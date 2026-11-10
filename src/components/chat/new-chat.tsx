"use client";

import { useCallback, useState, useRef, useEffect } from "react";
import { Command, Layers, Search } from "lucide-react";
import { useChatStore } from "#/lib/stores/chat";
import { useUploadStore } from "#/lib/stores/upload";
import { goToThread } from "#/lib/router";
import { useUserStore } from "#/lib/use-user";
import { useSourceStore } from "#/lib/stores/source";
import { useCommandMenuStore } from "#/lib/stores/command-menu";
import { sourceConfig } from "#/lib/tools/group-config";
import { sourceIcons } from "#/components/chat/source-visuals";
import { Kbd } from "#/components/ui/kbd";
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

const STACK_ICONS_MAX = 4;

function HeaderCommandPill() {
  const sources = useSourceStore((s) => s.sources);
  const isMenuOpen = useCommandMenuStore((s) => s.isOpen);

  const label = sources.length === 1 ? sourceConfig[sources[0]].label : "Sources";
  const shown = sources.slice(0, STACK_ICONS_MAX);
  const overflow = sources.length - shown.length;
  const buttonLabel =
    sources.length === 0
      ? "Sources and commands"
      : sources.length === 1
        ? `Source: ${sourceConfig[sources[0]].label} — sources and commands`
        : `Sources: ${sources.length} selected — sources and commands`;

  return (
    <button
      type="button"
      data-onboarding-sources
      onClick={() => useCommandMenuStore.getState().open()}
      title="Sources and commands"
      aria-label={buttonLabel}
      aria-haspopup="dialog"
      aria-expanded={isMenuOpen}
      className="group inline-flex max-w-full items-center gap-3 rounded-lg border border-border/50 bg-card/80 py-2.5 pl-4 pr-3.5 text-sm font-medium text-foreground shadow-sm backdrop-blur transition-all hover:border-border hover:bg-muted/60 active:scale-[0.97] cursor-pointer select-none"
    >
      <span className="flex min-w-0 items-center gap-2">
        {sources.length === 0 ? (
          <Layers className="size-[18px] shrink-0 text-muted-foreground" />
        ) : (
          <span className="flex shrink-0 -space-x-1">
            {shown.map((source) => {
              const Icon = sourceIcons[source];
              return (
                <span
                  key={source}
                  className="flex size-5 items-center justify-center rounded-none bg-transparent text-muted-foreground"
                >
                  <Icon className="size-[18px]" />
                </span>
              );
            })}
            {overflow > 0 && (
              <span className="flex size-5 items-center justify-center rounded-none bg-transparent text-[10px] font-bold text-muted-foreground">
                +{overflow}
              </span>
            )}
          </span>
        )}
        <span className="truncate">{label}</span>
      </span>
      <span className="h-5 w-px shrink-0 bg-border/60" aria-hidden />
      <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
        <Search className="size-[18px]" />
        <span className="hidden sm:inline">Commands</span>
      </span>
      <Kbd className="hidden shrink-0 h-7 min-w-7 sm:flex" aria-hidden>
        <Command className="size-3.5" />
        <span>K</span>
      </Kbd>
    </button>
  );
}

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
        {/* Desktop: floats top-center over the greeting. Mobile: flows at the
            top of the page so it never overlaps the greeting. */}
        <div className="flex justify-center pt-2 md:absolute md:left-1/2 md:top-2.5 md:-translate-x-1/2 md:pt-0">
          <HeaderCommandPill />
        </div>
        <KeyboardShortcutsButton className="absolute top-2.5 right-3 z-20 md:right-6" />
        <KeyboardShortcutsDialog />

        {/* One column, one axis. Greeting, agent cards, composer and recent
            chats all share the same left and right edges, so the screen reads as
            a single centred block. The cards previously broke out with negative
            margins, which put them on a wider axis than the composer and the
            recent-chats list — three different left edges down one screen. */}
        <div className="w-full max-w-2xl mx-auto flex flex-1 flex-col justify-center gap-7 md:gap-9 pb-16 md:pb-24">
          <div className="flex flex-col items-center gap-5 text-center">
            <Greeting name={user?.name} />
          </div>

          {/* Entry points: what this can actually do, one click each. Hidden
              once the user is already composing — they no longer need telling. */}
          {!input.trim() && <StarterAgents />}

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
              placeholderTexts={['Ask or search anything...', 'Type / for commands']}
              // No thread exists yet on this screen, so files are queued as
              // "pending" and transferred to the new thread once it's created.
              autoUploadFiles={false}
            />
          </div>

          {/* Below the composer, quiet. A returning user sees their last few
              threads; a new one sees nothing at all, which is the honest state. */}
          {!input.trim() && <RecentThreads />}
        </div>
      </main>
    </div>
  );
}