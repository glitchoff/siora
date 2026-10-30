"use client";

/**
 * Floating toolbar over a text selection inside the message list:
 * quote (into the composer), copy, dismiss. Shows after pointer-up so it
 * never fights an in-progress drag-select; hides on scroll/resize/collapse.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Quote, X } from "lucide-react";
import { cn } from "#/lib/utils";

const MAX_QUOTE_CHARS = 2000;

type SelectionInfo = { text: string; rect: DOMRect };

export function SelectionQuoteToolbar({
  containerRef,
  onQuote,
}: {
  containerRef: React.RefObject<HTMLElement | null>;
  onQuote: (text: string) => void;
}) {
  const [sel, setSel] = useState<SelectionInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const rafRef = useRef(0);

  const readSelection = useCallback(() => {
    const container = containerRef.current;
    const selection = document.getSelection();
    if (!container || !selection || selection.isCollapsed || draggingRef.current) {
      setSel(null);
      return;
    }
    if (!selection.anchorNode || !container.contains(selection.anchorNode)) {
      setSel(null);
      return;
    }
    const text = selection.toString().trim().slice(0, MAX_QUOTE_CHARS);
    if (!text || selection.rangeCount === 0) {
      setSel(null);
      return;
    }
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSel(null);
      return;
    }
    setSel({ text, rect });
    setCopied(false);
  }, [containerRef]);

  useEffect(() => {
    const onChange = () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(readSelection);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      document.removeEventListener("selectionchange", onChange);
      cancelAnimationFrame(rafRef.current);
    };
  }, [readSelection]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (toolbarRef.current?.contains(e.target as Node)) return;
      draggingRef.current = true;
      setSel(null);
    };
    const up = () => {
      draggingRef.current = false;
      readSelection();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
    };
  }, [readSelection]);

  useEffect(() => {
    if (!sel) return;
    const hide = () => setSel(null);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, { capture: true });
      window.removeEventListener("resize", hide);
    };
  }, [sel]);

  const dismiss = useCallback(() => {
    document.getSelection()?.removeAllRanges();
    setSel(null);
  }, []);

  const handleCopy = useCallback(() => {
    if (!sel) return;
    void navigator.clipboard.writeText(sel.text);
    setCopied(true);
    window.setTimeout(dismiss, 600);
  }, [sel, dismiss]);

  const handleQuote = useCallback(() => {
    if (!sel) return;
    onQuote(sel.text);
    dismiss();
  }, [sel, onQuote, dismiss]);

  if (!sel) return null;

  const left = Math.min(
    Math.max(sel.rect.left + sel.rect.width / 2, 130),
    window.innerWidth - 130,
  );
  const top = Math.max(sel.rect.top - 46, 8);

  const btn =
    "tap-44 grid size-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background";

  return (
    <div
      ref={toolbarRef}
      className="fixed z-50 flex -translate-x-1/2 items-center gap-0.5 rounded-xl border border-border/60 bg-card/95 p-1 shadow-lg backdrop-blur animate-in fade-in zoom-in-95 duration-150"
      style={{ left, top }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <button
        type="button"
        onClick={handleQuote}
        title="Quote to composer"
        aria-label="Quote to composer"
        className={cn(btn, "text-primary hover:text-primary")}
      >
        <Quote className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={handleCopy}
        title="Copy"
        aria-label="Copy"
        className={btn}
      >
        {copied ? <Check className="size-3.5 text-primary" /> : <Copy className="size-3.5" />}
      </button>
      <button
        type="button"
        onClick={dismiss}
        title="Dismiss"
        aria-label="Dismiss"
        className={btn}
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}