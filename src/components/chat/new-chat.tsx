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
      <Kbd className="shrink-0 h-7 min-w-7" aria-hidden>
        <Command className="size-3.5" />
        <span>K</span>
      </Kbd>
    </button>
  );
}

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
      <div className="fixed inset-0 pointer-events-none" aria-hidden>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,oklch(var(--primary)/0.08),transparent_55%)]" />
      </div>
      <main className="relative z-10 flex flex-1 flex-col px-4 md:px-6 md:justify-center">
        <div className="w-full max-w-2xl mx-auto flex justify-center max-md:pr-12 pt-2 md:absolute md:top-2.5 md:left-1/2 md:-translate-x-1/2 md:pt-0 md:px-2">
          <HeaderCommandPill />
        </div>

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
            // No thread exists yet on this screen, so files are queued as
            // "pending" and transferred to the new thread once it's created.
            autoUploadFiles={false}
          />
        </div>
      </main>
    </div>
  );
}