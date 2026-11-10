"use client";

/**
 * Per-message usage: tokens, latency, and what it cost.
 *
 * The icon is always present on an assistant message. The previous version
 * returned `null` when the metadata carried no `usage`, so the affordance
 * disappeared on exactly the messages someone would want to inspect.
 *
 * Two cases the old version got wrong:
 *   - a BYOK model is not in the static catalog, so `getModelBySlug` missed it
 *     and the panel said "Unknown Model";
 *   - a BYOK message costs Siora nothing, so showing a Siora credit figure was
 *     a lie. It reports tokens and lets the user see their own provider's rate.
 */
import * as React from "react";
import { Copy, Check, Info } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "#/components/ui/tooltip";
import { toast } from "sonner";
import type { UIMessage } from "ai";
import { getModelBySlug } from "#/lib/ai/model";

interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  durationSec: number;
  cost: number;
  modelSlug: string;
}

function readUsage(message: UIMessage): Usage | null {
  if (!message.metadata || typeof message.metadata !== "object") return null;
  const meta = message.metadata as Record<string, unknown>;
  const usage = meta.usage as
    | { promptTokens?: number; completionTokens?: number; cacheReadTokens?: number; totalTokens?: number }
    | undefined;

  const input = usage?.promptTokens ?? 0;
  const output = usage?.completionTokens ?? 0;
  const cache = usage?.cacheReadTokens ?? 0;
  const total = usage?.totalTokens ?? input + output;
  const durationSec = typeof meta.durationSec === "number" ? meta.durationSec : 0;
  const cost = typeof meta.cost === "number" ? meta.cost : 0;
  const modelSlug = typeof meta.model === "string" ? meta.model : "";

  // No usage and no model: there is nothing to say.
  if (!usage && !modelSlug) return null;

  return { inputTokens: input, outputTokens: output, cacheReadTokens: cache, totalTokens: total, durationSec, cost, modelSlug };
}

export function MessageAnalyticsModal({ message, ttftSec }: { message: UIMessage; ttftSec?: number }) {
  const [open, setOpen] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const usage = React.useMemo(() => readUsage(message), [message.metadata]);

  const isByok = usage?.modelSlug.startsWith("byok:") ?? false;
  const modelConfig = usage ? getModelBySlug(usage.modelSlug) : undefined;
  // A BYOK slug is not in the catalog; its label is not needed to be useful.
  const modelName = isByok
    ? "Your own model"
    : (modelConfig?.label ?? usage?.modelSlug.split("/").pop() ?? "Unknown model");

  const copy = async () => {
    if (!usage?.modelSlug) return;
    try {
      await navigator.clipboard.writeText(usage.modelSlug);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success("Copied");
    } catch {
      toast.error("Could not copy");
    }
  };

  const fresh = usage ? Math.max(0, usage.inputTokens - usage.cacheReadTokens) : 0;
  const perSec =
    usage && usage.durationSec > 0 ? Math.round(usage.totalTokens / usage.durationSec) : 0;

  return (
    <TooltipProvider delay={350}>
      <Dialog open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger
            render={
              <DialogTrigger
                render={
                  <button
                    type="button"
                    className="tap-44 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground/60 transition-colors hover:bg-accent/65 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
                    aria-label="Usage"
                  >
                    <Info className="size-3.5" />
                  </button>
                }
              />
            }
          />
          <TooltipContent side="top" className="text-xs">
            Usage
          </TooltipContent>
        </Tooltip>

        <DialogContent className="sm:max-w-[420px] p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-medium">Usage</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Tokens and timing for this reply
            </DialogDescription>
          </DialogHeader>

          {!usage ? (
            <p className="py-4 text-sm text-muted-foreground">
              No usage recorded for this message.
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Stat label="Input" value={fresh.toLocaleString()} />
                <Stat label="Output" value={usage.outputTokens.toLocaleString()} />
                {usage.cacheReadTokens > 0 && (
                  <Stat label="Cached" value={usage.cacheReadTokens.toLocaleString()} />
                )}
                <Stat label="Total" value={usage.totalTokens.toLocaleString()} />
                <Stat
                  label="Latency"
                  value={usage.durationSec > 0 ? `${usage.durationSec.toFixed(2)}s` : "—"}
                />
                <Stat
                  label={ttftSec ? "First token" : "Speed"}
                  value={
                    ttftSec
                      ? `${ttftSec.toFixed(2)}s`
                      : perSec > 0
                        ? `${perSec}/s`
                        : "—"
                  }
                />
              </dl>

              {/* One thin bar, three neutral steps. The accent marks the part
                  that is new work (fresh input), not every segment. */}
              {usage.totalTokens > 0 && (
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary"
                    style={{ width: `${(fresh / usage.totalTokens) * 100}%` }}
                  />
                  <div
                    className="h-full bg-muted-foreground/40"
                    style={{ width: `${(usage.cacheReadTokens / usage.totalTokens) * 100}%` }}
                  />
                  <div
                    className="h-full bg-primary/40"
                    style={{ width: `${(usage.outputTokens / usage.totalTokens) * 100}%` }}
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-foreground">{modelName}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {isByok
                      ? "Billed by your provider"
                      : usage.cost > 0
                        ? `${usage.cost.toFixed(4)} credits`
                        : "No charge — included in your plan"}
                  </p>
                </div>
                {usage.modelSlug && (
                  <button
                    type="button"
                    onClick={() => void copy()}
                    className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    aria-label="Copy model id"
                  >
                    {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  </button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-sm tabular-nums text-foreground">{value}</dd>
    </div>
  );
}
