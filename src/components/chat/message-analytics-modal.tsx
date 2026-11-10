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
import { Copy, Check, Info, KeyRound } from "lucide-react";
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
  input: number
  output: number
  fresh: number
  cacheRead: number
  cacheWrite: number
  reasoning: number
  total: number
  durationSec: number
  cost: number
  modelSlug: string
  modelLabel: string
  modelId: string
  modelProvider: string
  byok: boolean
  steps: number
  finishReason: string
  billedTo: 'byok' | 'free' | 'credits' | 'guest' | null
}

function readUsage(message: UIMessage): Usage | null {
  if (!message.metadata || typeof message.metadata !== 'object') return null
  const meta = message.metadata as Record<string, unknown>
  const raw = meta.usage as Record<string, number | undefined> | undefined

  const input = raw?.inputTokens ?? raw?.promptTokens ?? 0
  const output = raw?.outputTokens ?? raw?.completionTokens ?? 0
  const cacheRead = raw?.cacheReadTokens ?? 0
  const modelSlug = typeof meta.model === 'string' ? meta.model : ''

  if (!raw && !modelSlug) return null

  return {
    input,
    output,
    fresh: raw?.freshInputTokens ?? Math.max(0, input - cacheRead),
    cacheRead,
    cacheWrite: raw?.cacheWriteTokens ?? 0,
    reasoning: raw?.reasoningTokens ?? 0,
    total: raw?.totalTokens ?? input + output,
    durationSec: typeof meta.durationSec === 'number' ? meta.durationSec : 0,
    cost: typeof meta.cost === 'number' ? meta.cost : 0,
    modelSlug,
    modelLabel: typeof meta.modelLabel === 'string' ? meta.modelLabel : '',
    modelId: typeof meta.modelId === 'string' ? meta.modelId : '',
    modelProvider: typeof meta.modelProvider === 'string' ? meta.modelProvider : '',
    byok: meta.byok === true || modelSlug.startsWith('byok:'),
    steps: typeof meta.steps === 'number' ? meta.steps : 0,
    finishReason: typeof meta.finishReason === 'string' ? meta.finishReason : '',
    billedTo: (meta.billing as Usage['billedTo']) ?? null,
  }
}

export function MessageAnalyticsModal({ message, ttftSec }: { message: UIMessage; ttftSec?: number }) {
  const [open, setOpen] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const usage = React.useMemo(() => readUsage(message), [message.metadata]);

  // Everything is read from the message's own metadata, captured when the
  // request ran. No lookup, no API call, and it still names a model the user
  // has since deleted.
  const isByok = usage?.byok ?? false;
  const modelConfig = usage ? getModelBySlug(usage.modelSlug) : undefined;
  const modelName =
    usage?.modelLabel || modelConfig?.label || usage?.modelId || 'Unknown model';
  const modelProvider = usage?.modelProvider || modelConfig?.provider || '';
  const modelId = usage?.modelId || (isByok ? '' : usage?.modelSlug) || '';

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

  const fresh = usage?.fresh ?? 0;
  const perSec =
    usage && usage.durationSec > 0 ? Math.round(usage.total / usage.durationSec) : 0;
  const paidBy =
    usage?.billedTo === 'byok'
      ? 'Your provider'
      : usage?.billedTo === 'free'
        ? 'Free allowance'
        : usage?.billedTo === 'guest'
          ? 'Not billed'
          : usage && usage.cost > 0
            ? `${usage.cost.toFixed(4)} credits`
            : 'No credits charged';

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
          ) : usage.total === 0 ? (
            // A provider that does not report token counts in its stream gives
            // us nothing to show. Printing zeros reads as "this reply was free",
            // which is a different claim.
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">
                This provider did not report token usage.
              </p>
              <div className="flex items-center justify-between border-t border-border/60 pt-3 text-xs text-muted-foreground">
                <span>
                  {usage.durationSec > 0 ? `${usage.durationSec.toFixed(2)}s` : '—'}
                </span>
                <span>{paidBy}</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Stat label="Fresh input" value={fresh.toLocaleString()} />
                <Stat label="Output" value={usage.output.toLocaleString()} />
                {usage.cacheRead > 0 && (
                  <Stat label="Cache read" value={usage.cacheRead.toLocaleString()} />
                )}
                {usage.cacheWrite > 0 && (
                  <Stat label="Cache write" value={usage.cacheWrite.toLocaleString()} />
                )}
                {usage.reasoning > 0 && (
                  <Stat label="Reasoning" value={usage.reasoning.toLocaleString()} />
                )}
                <Stat label="Total" value={usage.total.toLocaleString()} />
                <Stat
                  label="Latency"
                  value={usage.durationSec > 0 ? `${usage.durationSec.toFixed(2)}s` : '—'}
                />
                <Stat
                  label={ttftSec ? 'First token' : 'Speed'}
                  value={
                    ttftSec
                      ? `${ttftSec.toFixed(2)}s`
                      : perSec > 0
                        ? `${perSec}/s`
                        : '—'
                  }
                />
                {usage.steps > 0 && <Stat label="Steps" value={String(usage.steps)} />}
                {usage.finishReason && <Stat label="Finished" value={usage.finishReason} />}
              </dl>

              {/* One thin bar, three neutral steps. The accent marks the part
                  that is new work (fresh input), not every segment. */}
              {usage.total > 0 && (
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary"
                    style={{ width: `${(fresh / usage.total) * 100}%` }}
                  />
                  <div
                    className="h-full bg-muted-foreground/40"
                    style={{ width: `${(usage.cacheRead / usage.total) * 100}%` }}
                  />
                  <div
                    className="h-full bg-primary/40"
                    style={{ width: `${(usage.output / usage.total) * 100}%` }}
                  />
                </div>
              )}

              <div className="flex items-start justify-between gap-2 border-t border-border/60 pt-3">
                {/* Wraps rather than truncating: the model name is the point of
                    this block, and a tag beside it used to push it off-screen
                    on a phone. */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="min-w-0 break-words text-sm text-foreground">
                      {modelName}
                    </span>
                    {isByok && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[var(--lagoon)]/20 bg-[var(--lagoon)]/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--lagoon-deep)]">
                        <KeyRound className="size-2.5" />
                        Your key
                      </span>
                    )}
                  </div>
                  {modelId && modelId !== modelName && (
                    <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground/70">
                      {modelId}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {modelProvider && <span>{modelProvider} · </span>}
                    {isByok ? 'no Siora credits' : paidBy}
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
