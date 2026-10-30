"use client";

import * as React from "react";
import { Info, Copy, Check, BarChart3, Clock, Coins, Cpu } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog";
import { Button } from "#/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "#/components/ui/tooltip";
import { toast } from "sonner";
import type { UIMessage } from "ai";
import { getModelBySlug } from "#/lib/ai/model";

export function MessageAnalyticsModal({
  message,
  ttftSec,
}: {
  message: UIMessage;
  ttftSec?: number;
}) {
  const [open, setOpen] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const analytics = React.useMemo(() => {
    if (message.metadata && typeof message.metadata === "object") {
      const metadata = message.metadata as any;
      const usage = metadata.usage as { promptTokens?: number; completionTokens?: number; cacheReadTokens?: number; totalTokens?: number } | undefined;
      const cost = metadata.cost as number | undefined;
      const model = metadata.model as string | undefined;
      const durationSec = metadata.durationSec as number | undefined;

      if (usage) {
        const input = usage.promptTokens ?? 0;
        const output = usage.completionTokens ?? 0;
        const cache = usage.cacheReadTokens ?? 0;
        return {
          model: model || "unknown-model",
          inputTokens: input,
          outputTokens: output,
          cacheReadTokens: cache,
          totalTokens: usage.totalTokens ?? (input + output),
          durationSec: durationSec ?? 0,
          status: metadata.status ?? 200,
          costSC: cost ?? 0,
        };
      }
    }

    return null;
  }, [message.metadata]);

  if (!analytics) return null;

  const handleCopyModel = async () => {
    try {
      await navigator.clipboard.writeText(analytics.model);
      setCopied(true);
      toast.success("Model ID copied to clipboard!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy model ID.");
    }
  };

  const tokensPerSec = analytics.durationSec > 0
    ? Math.round(analytics.totalTokens / analytics.durationSec)
    : 0;

  const freshInputTokens = Math.max(0, analytics.inputTokens - analytics.cacheReadTokens);
  const cachedTokens = analytics.cacheReadTokens;
  const outputTokens = analytics.outputTokens;
  const totalTokens = freshInputTokens + cachedTokens + outputTokens;

  const freshInputPercentage = totalTokens > 0 ? (freshInputTokens / totalTokens) * 100 : 0;
  const cachedPercentage = totalTokens > 0 ? (cachedTokens / totalTokens) * 100 : 0;
  const outputPercentage = totalTokens > 0 ? (outputTokens / totalTokens) * 100 : 0;

  const costFormatted = analytics.costSC > 0
    ? analytics.costSC < 0.01
      ? `${analytics.costSC.toFixed(4)} SC`
      : `${analytics.costSC.toFixed(2)} SC`
    : "0.00 SC";

  const modelConfig = getModelBySlug(analytics.model);
  const modelName = modelConfig?.label || analytics.model.split("/").pop() || "Unknown Model";

  return (
    <TooltipProvider>
      <Dialog open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger
            render={
              <DialogTrigger
                render={
                  <button
                    type="button"
                    className="tap-44 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground/60 transition-colors hover:bg-accent/65 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
                    aria-label="View generation analytics"
                  >
                    <Info className="size-3.5" />
                  </button>
                }
              />
            }
          />
          <TooltipContent side="top" className="text-xs">
            <p>View generation analytics</p>
          </TooltipContent>
        </Tooltip>

        <DialogContent className="sm:max-w-[460px] p-6 overflow-hidden rounded-3xl border border-border/40 bg-popover/95 backdrop-blur-xl shadow-2xl">
          <DialogHeader className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20">
                <BarChart3 className="size-4" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold tracking-tight">Generation Analytics</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Resource utilization & cost breakdown for this message.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="mt-2 space-y-5">
            <div className="grid grid-cols-3 gap-3">
              <div className="relative overflow-hidden rounded-2xl border border-border/30 bg-muted/40 p-3.5 flex flex-col justify-between group transition-all hover:border-border/50 hover:bg-muted/60">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary to-primary" />
                <Coins className="size-4 text-primary mb-2.5" />
                <div>
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Cost (SC)</p>
                  <p className="text-base font-bold text-foreground mt-0.5 tracking-tight">{costFormatted}</p>
                </div>
              </div>

              <div className="relative overflow-hidden rounded-2xl border border-border/30 bg-muted/40 p-3.5 flex flex-col justify-between group transition-all hover:border-border/50 hover:bg-muted/60">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary to-primary" />
                <Cpu className="size-4 text-primary mb-2.5" />
                <div>
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Total Tokens</p>
                  <p className="text-base font-bold text-foreground mt-0.5 tracking-tight">{analytics.totalTokens}</p>
                </div>
              </div>

              <div className="relative overflow-hidden rounded-2xl border border-border/30 bg-muted/40 p-3.5 flex flex-col justify-between group transition-all hover:border-border/50 hover:bg-muted/60">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-foreground/60 to-foreground/60" />
                <Clock className="size-4 text-foreground/70 mb-2.5" />
                <div>
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Latency</p>
                  <p className="text-base font-bold text-foreground mt-0.5 tracking-tight">
                    {analytics.durationSec > 0 ? `${analytics.durationSec.toFixed(2)}s` : "-"}
                  </p>
                </div>
              </div>
            </div>

            {(analytics.durationSec > 0 || (ttftSec ?? 0) > 0) && (
              <div className="rounded-2xl border border-border/30 bg-muted/20 px-4 py-3 flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                  </span>
                  <span className="text-muted-foreground font-medium">
                    {ttftSec ? "TTFT (first token)" : "Generation Speed"}
                  </span>
                </div>
                <span className="font-bold text-foreground">
                  {ttftSec
                    ? `${ttftSec.toFixed(2)}s`
                    : `${tokensPerSec} tokens/sec`}
                </span>
              </div>
            )}

            <div className="space-y-2.5 border border-border/30 bg-muted/10 p-4 rounded-2xl">
              <div className="flex justify-between items-center text-xs font-semibold text-muted-foreground">
                <span>Token Distribution</span>
                <span className="text-foreground">{totalTokens} Total</span>
              </div>

              <div className="h-3 w-full rounded-full bg-muted overflow-hidden flex">
                <div
                  className="h-full bg-gradient-to-r from-primary to-primary transition-all duration-300"
                  style={{ width: `${freshInputPercentage}%` }}
                  title={`Fresh Input: ${freshInputTokens} tokens`}
                />
                {cachedTokens > 0 && (
                  <div
                    className="h-full bg-gradient-to-r from-foreground/50 to-foreground/50 transition-all duration-300"
                    style={{ width: `${cachedPercentage}%` }}
                    title={`Cached Input: ${cachedTokens} tokens`}
                  />
                )}
                <div
                  className="h-full bg-gradient-to-r from-primary/60 to-primary/60 transition-all duration-300"
                  style={{ width: `${outputPercentage}%` }}
                  title={`Output: ${outputTokens} tokens`}
                />
              </div>

              <div className="space-y-1.5 pt-1 text-xs">
                <div className="flex justify-between items-center font-medium">
                  <div className="flex items-center gap-1.5">
                    <div className="size-2 rounded-full bg-primary" />
                    <span className="text-muted-foreground">Fresh Input:</span>
                  </div>
                  <div>
                    <span className="text-foreground font-semibold">{freshInputTokens}</span>
                    {totalTokens > 0 && (
                      <span className="text-[10px] text-muted-foreground/60 ml-1">({Math.round(freshInputPercentage)}%)</span>
                    )}
                  </div>
                </div>

                {cachedTokens > 0 && (
                  <div className="flex justify-between items-center font-medium">
                    <div className="flex items-center gap-1.5">
                      <div className="size-2 rounded-full bg-foreground/50" />
                      <span className="text-muted-foreground">Cached Read:</span>
                    </div>
                    <div>
                      <span className="text-foreground font-semibold">{cachedTokens}</span>
                      {totalTokens > 0 && (
                        <span className="text-[10px] text-muted-foreground/60 ml-1">({Math.round(cachedPercentage)}%)</span>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex justify-between items-center font-medium">
                  <div className="flex items-center gap-1.5">
                    <div className="size-2 rounded-full bg-primary/60" />
                    <span className="text-muted-foreground">Output:</span>
                  </div>
                  <div>
                    <span className="text-foreground font-semibold">{outputTokens}</span>
                    {totalTokens > 0 && (
                      <span className="text-[10px] text-muted-foreground/60 ml-1">({Math.round(outputPercentage)}%)</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Model Name</span>
              <div className="flex items-center gap-2 rounded-2xl border border-border/30 bg-muted/40 p-2 pl-3">
                <span className="text-xs text-foreground font-semibold truncate flex-1 select-all">
                  {modelName}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0 cursor-pointer"
                  onClick={handleCopyModel}
                  title="Copy Model ID"
                  aria-label="Copy Model ID"
                >
                  {copied ? <Check className="size-3 text-primary" /> : <Copy className="size-3" />}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}