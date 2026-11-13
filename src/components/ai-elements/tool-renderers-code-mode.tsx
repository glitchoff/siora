"use client";

/**
 * Code-mode renderer — one program as a collapsed group with its tool calls on
 * a rail.
 *
 * **The shape.** A program is not interesting as a card of JSON; it is
 * interesting as a *sequence of calls*. So it renders like a folded tool group:
 * a single summary row ("Ran program · 4 tool calls"), and underneath it the
 * calls themselves, flush-stacked on a vertical rail. That is one row in the
 * transcript instead of one row per call.
 *
 * **Why the rail and not cards.** Cards give every call a border and a
 * background, so five calls read as five competing boxes. The rail gives the
 * sequence a single spine and lets the calls be quiet text on it. Same
 * information, a third of the visual noise.
 *
 * **Flush stacking is deliberate.** Chips have no gap so the rail is continuous
 * from the first call to the last. A gap turns one spine into dashes.
 */
import type { ToolCallTrace } from "#/lib/code-mode/executor";
import { registerToolRenderer, type ToolPartData } from "#/lib/ai/tool-registry";
import { cn } from "#/lib/utils";
import { ChevronRightIcon, TriangleAlertIcon } from "lucide-react";
import { useMemo } from "react";
import { CodeBlock } from "./code-block";

/** The executor's return shape. Mirrors `ExecutionResult` in executor.ts. */
interface ExecutionOutput {
  ok?: boolean;
  result?: unknown;
  logs?: string[];
  error?: string;
  toolCalls?: number;
  durationMs?: number;
  trace?: ToolCallTrace[];
}

function asOutput(value: unknown): ExecutionOutput | null {
  if (typeof value !== "object" || value === null) return null;
  return value as ExecutionOutput;
}

/** `mcp_neon_run_sql` → `run_sql`, `web_search` → `web_search`. */
function shortName(name: string): string {
  const mcp = /^mcp_[a-z0-9]+_(.+)$/i.exec(name);
  return mcp ? mcp[1]! : name;
}

function durationLabel(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/** One call on the rail: dot, verb, target, timing. */
function TraceRow({ call, last }: { call: ToolCallTrace; last: boolean }) {
  return (
    <li className="relative flex items-center gap-2 py-1 pl-6 text-xs">
      {/* The rail itself: a hairline down the left, stopping at the last dot. */}
      <span
        aria-hidden
        className={cn(
          "absolute left-[7px] w-px bg-border",
          last ? "top-0 h-[15px]" : "inset-y-0",
        )}
      />
      {/* The node. Muted for success, destructive for failure — colour means
          "something went wrong", never "this is a tool call". */}
      <span
        aria-hidden
        className={cn(
          "absolute left-[4px] top-1/2 size-[7px] -translate-y-1/2 rounded-full border",
          call.ok
            ? "border-border bg-background"
            : "border-destructive bg-destructive",
        )}
      />
      <span className="shrink-0 text-muted-foreground">
        {call.ok ? "Called" : "Failed"}
      </span>
      <span
        className={cn(
          "truncate font-mono",
          call.ok ? "text-foreground" : "text-destructive",
        )}
      >
        {shortName(call.name)}
      </span>
      <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">
        {durationLabel(call.durationMs)}
      </span>
    </li>
  );
}

export function CodeModeCard({ part }: { part: ToolPartData }) {
  const code = useMemo(() => {
    const input = part.input as { code?: unknown } | null | undefined;
    return typeof input?.code === "string" ? input.code : "";
  }, [part.input]);

  const output = useMemo(() => asOutput(part.output), [part.output]);
  const running = part.state === "input-available" || part.state === "input-streaming";
  const failed = part.state === "output-error" || output?.ok === false;
  const trace = Array.isArray(output?.trace) ? output.trace : [];
  const logs = Array.isArray(output?.logs) ? output.logs : [];
  const errorText =
    output?.error ?? (part.state === "output-error" ? part.errorText : undefined);

  const summary = [
    typeof output?.toolCalls === "number"
      ? `${output.toolCalls} tool call${output.toolCalls === 1 ? "" : "s"}`
      : null,
    typeof output?.durationMs === "number" ? durationLabel(output.durationMs) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <details
      className="group not-prose mb-4 w-full"
      // A failure is the one case worth opening unasked.
      open={failed}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
        <span className="font-medium">
          {running ? "Running program" : failed ? "Program failed" : "Ran program"}
        </span>
        {summary && (
          <span className="truncate text-muted-foreground text-xs">{summary}</span>
        )}
      </summary>

      <div className="mt-1 flex flex-col gap-2 pl-[7px]">
        {trace.length > 0 && (
          <ul className="-ml-[7px] flex flex-col">
            {trace.map((call, i) => (
              <TraceRow
                key={`${call.name}-${i}`}
                call={call}
                last={i === trace.length - 1}
              />
            ))}
          </ul>
        )}

        {errorText && (
          <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-2 text-destructive text-xs">
            <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />
            <span className="whitespace-pre-wrap break-words">{errorText}</span>
          </div>
        )}

        {code.length > 0 && (
          <details className="group/code">
            <summary className="cursor-pointer list-none text-muted-foreground text-xs outline-none hover:text-foreground [&::-webkit-details-marker]:hidden">
              Show program
            </summary>
            <div className="mt-1 overflow-hidden rounded-md border">
              <CodeBlock code={code} language="javascript" />
            </div>
          </details>
        )}

        {!errorText && output?.ok && (
          <details className="group/result">
            <summary className="cursor-pointer list-none text-muted-foreground text-xs outline-none hover:text-foreground [&::-webkit-details-marker]:hidden">
              Show result
            </summary>
            <div className="mt-1 max-h-80 overflow-auto rounded-md border">
              <CodeBlock
                code={
                  typeof output.result === "string"
                    ? output.result
                    : JSON.stringify(output.result ?? null, null, 2)
                }
                language="json"
              />
            </div>
          </details>
        )}

        {logs.length > 0 && (
          <details className="group/logs">
            <summary className="cursor-pointer list-none text-muted-foreground text-xs outline-none hover:text-foreground [&::-webkit-details-marker]:hidden">
              Logs · {logs.length}
            </summary>
            <div className="mt-1 max-h-64 overflow-auto rounded-md border">
              <CodeBlock code={logs.join("\n")} language="json" />
            </div>
          </details>
        )}
      </div>
    </details>
  );
}

registerToolRenderer("code_mode", CodeModeCard);
