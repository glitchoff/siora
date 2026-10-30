"use client";

import { useEffect, useRef, useState } from "react";
import { Flag, Loader2, Check } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog";
import { Button } from "#/components/ui/button";
import { Textarea } from "#/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "#/components/ui/tooltip";
import { toast } from "sonner";
import { cn } from "#/lib/utils";
import type { UIMessage } from "ai";

interface MessageFeedbackDialogProps {
  message: UIMessage;
  threadId: string;
}

const MIN = 10;
const MAX = 2000;

type Step = "form" | "done";

export function MessageFeedbackDialog({ message, threadId }: MessageFeedbackDialogProps) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"report" | "feedback">("report");
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState<Step>("form");
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      setStep("form");
      setText("");
      setType("report");
      setTimeout(() => textRef.current?.focus(), 100);
    }
  }, [open]);

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if (trimmed.length < MIN) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/messages/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messageId: message.id,
          threadId,
          type,
          message: trimmed,
        }),
      });

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Failed to submit feedback");
      }

      setStep("done");
      setTimeout(() => { setOpen(false); setStep("form"); }, 1200);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (!submitting && text.trim().length >= MIN) handleSubmit();
    }
    if (e.key === "Escape" && !submitting) {
      setOpen(false);
    }
  };

  return (
    <TooltipProvider>
      <Dialog open={open} onOpenChange={(v) => { if (!submitting) setOpen(v); }}>
        <Tooltip>
          <TooltipTrigger
            render={
              <DialogTrigger
                render={
                  <button
                    type="button"
                    className="tap-44 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground/40 transition-colors hover:bg-accent/65 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
                    aria-label="Report or give feedback"
                  >
                    <Flag className="size-3.5" />
                  </button>
                }
              />
            }
          />
          <TooltipContent side="top" className="text-xs">
            <p>Report or give feedback</p>
          </TooltipContent>
        </Tooltip>

        <DialogContent
          onKeyDown={handleKeyDown}
          className="sm:max-w-[420px] rounded-3xl border border-border/40 bg-popover/95 backdrop-blur-xl shadow-2xl transition-all duration-200"
        >
          {step === "done" ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3 animate-in fade-in zoom-in-95 duration-300">
              <div className="size-12 rounded-full bg-primary/15 flex items-center justify-center">
                <Check className="size-6 text-primary" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                {type === "report" ? "Report sent" : "Feedback sent"}
              </p>
              <p className="text-xs text-muted-foreground">Thanks for helping improve Siora</p>
            </div>
          ) : (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2.5">
                  <div className={cn(
                    "p-2 rounded-xl border",
                    type === "report"
                      ? "bg-destructive/10 text-destructive border-destructive/20"
                      : "bg-primary/10 text-primary border-primary/20",
                  )}>
                    <Flag className="size-4" />
                  </div>
                  <div>
                    <DialogTitle className="text-lg font-bold tracking-tight">Report or Feedback</DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                      Help improve Siora by reporting issues or sharing feedback about this response.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-4">
                <div className="relative flex bg-muted/40 rounded-xl p-1">
                  <div
                    className={cn(
                      "absolute inset-y-1 w-1/2 rounded-lg bg-background shadow-sm border border-border/40 transition-all duration-200",
                      type === "feedback" ? "translate-x-[calc(100%-2px)]" : "translate-x-0",
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => setType("report")}
                    className="relative z-10 flex-1 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer"
                  >
                    Report an error
                  </button>
                  <button
                    type="button"
                    onClick={() => setType("feedback")}
                    className="relative z-10 flex-1 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer"
                  >
                    Give feedback
                  </button>
                </div>

                <div className="space-y-1.5">
                  <Textarea
                    ref={textRef}
                    placeholder={
                      type === "report"
                        ? "Describe the issue with this response..."
                        : "Share your thoughts on this response..."
                    }
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    className="min-h-[110px] resize-none transition-shadow duration-200"
                    maxLength={MAX}
                  />
                  <div className="flex items-center justify-between">
                    {text.length > 0 && text.length < MIN && (
                      <span className="text-[10px] text-destructive font-medium">
                        {text.length}/{MIN} minimum
                      </span>
                    )}
                    <span className={cn(
                      "text-[10px] tabular-nums ml-auto",
                      text.length >= MIN ? "text-primary" : "text-muted-foreground",
                    )}>
                      {text.length}/{MAX}
                    </span>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => { setOpen(false); setText(""); }}
                    disabled={submitting}
                    className="text-muted-foreground"
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant={type === "report" ? "destructive" : "default"}
                    onClick={handleSubmit}
                    disabled={submitting || text.trim().length < MIN}
                    className="min-w-[130px]"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                        Sending...
                      </>
                    ) : type === "report" ? (
                      "Submit Report"
                    ) : (
                      "Submit Feedback"
                    )}
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}