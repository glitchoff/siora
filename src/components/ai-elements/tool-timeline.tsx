"use client";

/**
 * tool-timeline.tsx — the grouped tool rail.
 *
 * Renders one step per tool call (plus a step per reasoning run) inside a
 * single collapsible card: a live header while work is happening, a summary
 * once it's done. Dedicated step components exist for tools with a real card
 * shape (sandbox, weather, crypto, date & time, memory); everything else gets
 * the generic result list.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Brain,
  Circle,
  CircleCheck,
  CloudSun,
  Code2,
  FileEdit,
  FilePlus,
  FileText,
  GraduationCap,
  Lightbulb,
  Link2,
  Loader2,
  Puzzle,
  Search,
  Sun,
  Terminal,
  ToolCase,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "#/lib/utils.ts";
import {
  ChainOfThought,
  ChainOfThoughtContent,
  ChainOfThoughtHeader,
  ChainOfThoughtSearchResult,
  ChainOfThoughtSearchResults,
  ChainOfThoughtStep,
} from "#/components/ai-elements/chain-of-thought.tsx";
import { ResultRow } from "#/components/ai-elements/search-results.tsx";
import {
  extractUnifiedResults,
  getQueryPills,
  type UnifiedResult,
} from "#/components/ai-elements/tool-part-utils.ts";
import {
  extractToolPartData,
  groupError,
  groupTimelineParts,
  isPartDone,
  summarize,
  type TimelineGroup,
  type TimelineKind,
  type TimelinePart,
} from "#/components/ai-elements/tool-timeline-parts.ts";

// ── Per-kind icons ────────────────────────────────────────────────────────────

const KIND_ICON: Record<TimelineKind, LucideIcon> = {
  search: Search,
  retrieve: Link2,
  academic: GraduationCap,
  code: Code2,
  crypto: BarChart3,
  sandbox: Terminal,
  datetime: Circle,
  weather: CloudSun,
  memory: Brain,
  reasoning: Lightbulb,
  other: ToolCase,
};

const SANDBOX_ICON: Record<string, LucideIcon> = {
  sandbox_bash: Terminal,
  sandbox_create_file: FilePlus,
  sandbox_str_replace: FileEdit,
  sandbox_view: FileText,
  sandbox_load_skills: Puzzle,
};

// ── Live loader ───────────────────────────────────────────────────────────────

const ACTION_BY_KIND: Record<TimelineKind, string> = {
  search: "Searching the web",
  retrieve: "Reading sources",
  academic: "Searching papers",
  code: "Searching code",
  crypto: "Pulling market data",
  sandbox: "Running code",
  datetime: "Checking the time",
  weather: "Checking the weather",
  memory: "Checking memory",
  reasoning: "Thinking",
  other: "Working",
};

function Live() {
  return (
    <span className="grid h-4 w-4 shrink-0 grid-cols-3 gap-[3px]">
      {Array.from({ length: 9 }).map((_, i) => (
        <span
          className="size-[3px] animate-pulse rounded-full bg-primary"
          key={i}
          style={{ animationDelay: `${i * 90}ms` }}
        />
      ))}
    </span>
  );
}

/** Compacted AI step tail shown while the assistant is still working. */
function WorkingStep() {
  return (
    <ChainOfThoughtStep
      collapsible={false}
      iconNode={
        <span
          aria-label="working"
          className="flex shrink-0 items-center gap-[3px]"
        >
          {[0, 1, 2].map((i) => (
            <span
              className="size-1.5 animate-pulse rounded-full bg-muted-foreground/50"
              key={i}
              style={{ animationDelay: `${i * 200}ms` }}
            />
          ))}
        </span>
      }
      label={<span />}
      last
    />
  );
}

// ── Query pills + result list ────────────────────────────────────────────────

function QueryBadges({ queries }: { queries: string[] }) {
  if (queries.length === 0) return null;
  return (
    <ChainOfThoughtSearchResults>
      {queries.map((q, i) => (
        <ChainOfThoughtSearchResult key={`${q}-${i}`}>{q}</ChainOfThoughtSearchResult>
      ))}
    </ChainOfThoughtSearchResults>
  );
}

function ResultList({
  results,
  scroll = false,
}: {
  results: UnifiedResult[];
  scroll?: boolean;
}) {
  if (results.length === 0) return null;
  const list = (
    <div className="divide-y divide-border/60 overflow-hidden rounded-xl border bg-card/10">
      {results.map((r, i) => (
        <ResultRow icon={<span className="size-3" />} key={i} result={r} />
      ))}
    </div>
  );
  if (!scroll) return list;
  // Compact scrollable box when a step carries many results.
  return (
    <div
      className={cn(
        "not-prose overflow-y-auto pr-1",
        "[scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5",
        "[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border"
      )}
      style={{ maxHeight: 264 }}
    >
      {list}
    </div>
  );
}

function displayToolName(name: string) {
  return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Sandbox inline renderer ───────────────────────────────────────────────────

function basename(path: string) {
  return (
    path
      .split(/[/\\]/)
      .filter(Boolean)
      .pop() ?? path
  );
}

function firstLine(text: string) {
  const line =
    text
      .split("\n")
      .map((l) => l.trim())
      .find(Boolean) ?? "";
  return line.length > 90 ? `${line.slice(0, 90)}…` : line;
}

function CodeBlock({ text, destructive }: { text: string; destructive?: boolean }) {
  if (!text.trim()) return null;
  return (
    <pre
      className={cn(
        "max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border p-2.5 font-mono text-xs leading-relaxed",
        destructive
          ? "border-destructive/30 bg-destructive/5 text-destructive"
          : "border-border bg-muted/60 text-foreground"
      )}
    >
      {text}
    </pre>
  );
}

/** Live write-file stream: plain <pre>, autoscroll pinned to bottom. */
function StreamingWriteBox({ text, path }: { text: string; path: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = boxRef.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [text]);

  const onScroll = () => {
    const el = boxRef.current;
    if (!el) return;
    pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 rounded-lg border border-border/50 bg-card px-3 py-2 font-mono text-xs shadow-sm">
        <span className="shrink-0 select-none text-muted-foreground">writing</span>
        <span className="min-w-0 flex-1 truncate text-foreground">{path}</span>
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {text.length.toLocaleString()} chars
        </span>
      </div>
      <div
        className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/60 p-2.5 font-mono text-xs leading-relaxed text-foreground [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border"
        onScroll={onScroll}
        ref={boxRef}
      >
        {text}
        <span className="ml-px inline-block h-3.5 w-[2px] translate-y-0.5 animate-pulse bg-primary/80" />
      </div>
    </div>
  );
}

function SandboxStepContent({ part }: { part: TimelinePart }) {
  const data = extractToolPartData(part);
  if (!data) return null;
  const input = data.input;
  const output = isRecord(data.output) ? data.output : undefined;
  const loading = !isPartDone(part);

  if (data.toolName === "sandbox_bash") {
    const command = String(input.command ?? "");
    const stdout = String(output?.output ?? "");
    const stderr = String(output?.error ?? "");
    const exitCode = output?.exitCode as number | undefined;
    return (
      <div className="space-y-2">
        <div className="rounded-lg border border-border/50 bg-card px-3 py-2 font-mono text-xs text-foreground shadow-sm">
          <span className="mr-1.5 select-none text-muted-foreground">$</span>
          {command}
        </div>
        {stdout && <CodeBlock text={stdout} />}
        {stderr && <CodeBlock destructive text={stderr} />}
        {!loading && !stdout && !stderr && exitCode !== undefined && (
          <div className="text-xs text-muted-foreground">exit code {exitCode}</div>
        )}
      </div>
    );
  }

  const isView = data.toolName === "sandbox_view";
  const content = String(output?.content ?? "");
  const message = String(output?.message ?? "");

  if (data.toolName === "sandbox_create_file" && loading) {
    const streaming = String(input.content ?? "");
    if (streaming) {
      return (
        <StreamingWriteBox path={String(input.path ?? "")} text={streaming} />
      );
    }
  }

  if (isView) {
    if (loading) return null;
    if (content) return <CodeBlock text={content} />;
    return <div className="text-xs text-muted-foreground">empty</div>;
  }

  if (data.toolName === "sandbox_load_skills") {
    const requested = Array.isArray(input.names)
      ? (input.names as unknown[]).map(String).filter(Boolean)
      : [];
    const rawSkills = output?.skills;
    const entries: [string, string][] =
      isRecord(rawSkills) && !Array.isArray(rawSkills)
        ? Object.entries(rawSkills).map(([k, v]) => [k, typeof v === "string" ? v : ""])
        : [];
    const loaded = entries.map(([k]) => k);
    const shown = loaded.length > 0 ? loaded : requested;
    // Pure frontmatter, verbatim — skills without one contribute nothing.
    const fmBlocks = entries
      .map(([, md]) => {
        const fence = /^---\s*[\r\n]+([\s\S]*?)[\r\n]+---/.exec(md.trim());
        if (!fence) return "";
        const fm = fence[1].trim();
        return fm.length > 600
          ? `---\n${fm.slice(0, 600)}\n… [truncated]\n---`
          : `---\n${fm}\n---`;
      })
      .filter(Boolean)
      .join("\n\n");
    return (
      <div className="space-y-2">
        {shown.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {shown.map((s) => (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-md border border-border/50 px-1.5 py-0.5 font-mono text-[11px]",
                  loading
                    ? "bg-muted/20 text-muted-foreground"
                    : "bg-muted/40 text-foreground/80"
                )}
                key={s}
              >
                {loading ? (
                  <Loader2 className="size-3 animate-spin text-muted-foreground" />
                ) : (
                  <Puzzle className="size-3 text-muted-foreground" />
                )}
                {s}
              </span>
            ))}
          </div>
        )}
        {loading && <div className="text-xs text-muted-foreground">Downloading…</div>}
        {!loading && fmBlocks && <CodeBlock text={fmBlocks} />}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border/50 bg-card px-3 py-2 text-xs text-muted-foreground shadow-sm">
      {message || (loading ? "Working…" : "Done")}
    </div>
  );
}

const LABEL_NICE: Record<string, string> = {
  sandbox_bash: "Shell",
  sandbox_create_file: "Write file",
  sandbox_str_replace: "Edit file",
  sandbox_view: "View file",
  sandbox_load_skills: "Load skills",
};

function sandboxStepArg(input: Record<string, unknown>) {
  const command = String(input.command ?? "");
  if (command) return basename(firstLine(command));
  const names = Array.isArray(input.names)
    ? (input.names as unknown[]).map(String).filter(Boolean)
    : [];
  if (names.length > 0) return names.join(", ");
  return basename(String(input.path ?? ""));
}

function SandboxStep({ group, last, active }: StepProps) {
  const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
  const part = group.parts[0];
  const data = extractToolPartData(part);
  const toolName = data?.toolName ?? "";
  const arg = sandboxStepArg(data?.input ?? {});

  let labelText = LABEL_NICE[toolName] ?? toolName;
  let showArg = arg;
  if (toolName === "sandbox_load_skills") {
    showArg = "";
    const done = data ? isPartDone(part) : false;
    if (!done) {
      labelText = "Loading skills…";
    } else {
      const rawSkills = (data?.output as Record<string, unknown> | undefined)?.skills;
      const loadedNames = isRecord(rawSkills) ? Object.keys(rawSkills) : [];
      const requested = Array.isArray(data?.input.names)
        ? (data!.input.names as unknown[]).map(String).filter(Boolean)
        : [];
      const names = loadedNames.length > 0 ? loadedNames : requested;
      labelText =
        names.length > 0
          ? `Loaded ${names.length} skill${names.length === 1 ? "" : "s"}: ${names.join(", ")}`
          : "Skills loaded";
    }
  }

  return (
    <ChainOfThoughtStep
      defaultOpen={active}
      icon={SANDBOX_ICON[toolName] ?? Terminal}
      iconNode={live ? <Live /> : undefined}
      label={
        <span className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold text-foreground">
          <span className="truncate">{labelText}</span>
          {showArg && (
            <span className="truncate font-mono text-xs text-muted-foreground">
              {showArg}
            </span>
          )}
        </span>
      }
      last={last}
    >
      <SandboxStepContent part={part} />
    </ChainOfThoughtStep>
  );
}

// ── Research steps ────────────────────────────────────────────────────────────

function resultsFor(part: TimelinePart) {
  const data = extractToolPartData(part);
  if (!data) return { results: [] as UnifiedResult[], datetime: "" };
  return { results: extractUnifiedResults(data), datetime: datetimeOf(data) };
}

function datetimeOf(data: {
  toolName: string;
  output: unknown;
}): string {
  if (data.toolName !== "datetime") return "";
  const o = isRecord(data.output) ? data.output : null;
  if (!o) return "";
  const raw = (o.datetime ?? o.date ?? o.time) as string | undefined;
  if (!raw) return "";
  try {
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: (o.timezone as string) || undefined,
      timeZoneName: "short",
    }).format(d);
  } catch {
    return raw;
  }
}

function ResultStep({ group, last, active }: StepProps) {
  const [userOpen, setUserOpen] = useState(false);
  const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
  const open = active || userOpen;
  const data = extractToolPartData(group.parts[0]);
  if (!data) return null;
  const labelText = displayToolName(data.toolName);
  // Pills that merely repeat the step label add noise — drop them.
  const queries = getQueryPills(data).filter(
    (q) => q.toLowerCase() !== labelText.toLowerCase()
  );
  const isRetrieve = data.toolName === "retrieve" || data.toolName === "basic_retrieve";
  // For retrieved pages, show the actual page text instead of a list of URLs.
  const retrieveResults = isRetrieve
    ? isRecord(data.output)
      ? (Array.isArray(data.output.results) ? data.output.results : [])
      : []
    : [];
  const pageText = (retrieveResults as Record<string, unknown>[])
    .map((r) => r.content as string | null)
    .filter(Boolean)
    .join("\n\n---\n\n");
  const retrieveErrors = (retrieveResults as Record<string, unknown>[])
    .map((r) => r.error as string | null)
    .filter(Boolean) as string[];
  const results = resultsFor(group.parts[0]).results;
  const n = results.length;
  const Icon = KIND_ICON[group.kind] ?? Search;

  return (
    <ChainOfThoughtStep
      collapsible
      icon={Icon}
      iconNode={live ? <Live /> : undefined}
      label={<span className="truncate">{labelText}</span>}
      last={last}
      onOpenChange={setUserOpen}
      open={open}
    >
      <QueryBadges queries={queries} />
      {isRetrieve ? (
        <>
          {!data.output && (
            <p className="text-xs text-muted-foreground">Fetching page…</p>
          )}
          {pageText && <CodeBlock text={pageText} />}
          {retrieveErrors.map((e, i) => (
            <p
              className="flex items-start gap-1.5 text-xs text-destructive/90"
              key={i}
            >
              <span className="mt-px size-3 shrink-0">!</span>
              {e}
            </p>
          ))}
        </>
      ) : (
        <>
          {n > 0 && (
            <p className="text-xs text-muted-foreground">
              {n} result{n === 1 ? "" : "s"}
            </p>
          )}
          <ResultList results={results} scroll={n > 5} />
        </>
      )}
    </ChainOfThoughtStep>
  );
}

// ── Weather card ──────────────────────────────────────────────────────────────

const WMO: Record<number, { label: string; icon: LucideIcon }> = {
  0: { label: "Clear sky", icon: Sun },
  1: { label: "Mainly clear", icon: Sun },
  2: { label: "Partly cloudy", icon: CloudSun },
  3: { label: "Overcast", icon: CloudSun },
  45: { label: "Foggy", icon: CloudSun },
  48: { label: "Freezing fog", icon: CloudSun },
  51: { label: "Light drizzle", icon: CloudSun },
  53: { label: "Drizzle", icon: CloudSun },
  55: { label: "Heavy drizzle", icon: CloudSun },
  61: { label: "Light rain", icon: CloudSun },
  63: { label: "Rain", icon: CloudSun },
  65: { label: "Heavy rain", icon: CloudSun },
  71: { label: "Light snow", icon: CloudSun },
  73: { label: "Snow", icon: CloudSun },
  75: { label: "Heavy snow", icon: CloudSun },
  80: { label: "Rain showers", icon: CloudSun },
  81: { label: "Rain showers", icon: CloudSun },
  82: { label: "Violent showers", icon: CloudSun },
  95: { label: "Thunderstorm", icon: CloudSun },
  96: { label: "Thunderstorm, hail", icon: CloudSun },
  99: { label: "Thunderstorm, hail", icon: CloudSun },
};

function dirLabel(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(deg / 45) % 8];
}

function WeatherStep({ group, last }: StepProps) {
  const data = extractToolPartData(group.parts[0]);
  const o = isRecord(data?.output) ? data!.output : {};
  const loading = !isPartDone(group.parts[0]);
  // New tool returns a flat object; older persisted messages carry the raw
  // Open-Meteo payload nested under current_weather.
  const cw = (isRecord(o.current_weather) ? o.current_weather : o) as Record<
    string,
    unknown
  >;
  const cond =
    WMO[cw.weathercode as number] ?? ({ label: "Unknown", icon: CloudSun } as const);
  const CondIcon = cond.icon;
  const input = data?.input ?? {};
  const location =
    typeof o.location === "string" && o.location
      ? o.location
      : typeof input.location === "string" && input.location
        ? input.location
        : typeof o.latitude === "number" && typeof o.longitude === "number"
          ? `${o.latitude.toFixed(2)}, ${o.longitude.toFixed(2)}`
          : typeof input.latitude === "number" && typeof input.longitude === "number"
            ? `${input.latitude.toFixed(2)}, ${input.longitude.toFixed(2)}`
            : "";

  return (
    <ChainOfThoughtStep
      icon={CloudSun}
      label={
        <span className="text-[15px] font-semibold text-foreground">
          Weather{location ? ` · ${location}` : ""}
        </span>
      }
      last={last}
    >
      {loading ? (
        <div className="rounded-xl border border-border/50 bg-card px-4 py-3 text-xs text-muted-foreground shadow-sm">
          Fetching…
        </div>
      ) : typeof o.error === "string" ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs text-destructive/90">
          {o.error}
        </div>
      ) : (
        <div className="flex items-center gap-4 rounded-xl border border-border/50 bg-card px-4 py-3 shadow-sm">
          <CondIcon className="size-9 shrink-0 text-primary" strokeWidth={1.5} />
          <div className="min-w-0 flex-1">
            <div className="font-mono text-2xl font-semibold leading-none text-foreground tabular-nums">
              {cw.temperature != null
                ? `${Math.round(cw.temperature as number)}°C`
                : "--"}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{cond.label}</div>
          </div>
          <div className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
            <div>
              {cw.windspeed != null
                ? `${Math.round(cw.windspeed as number)} km/h`
                : ""}
            </div>
            <div>
              {cw.winddirection != null
                ? `${Math.round(cw.winddirection as number)}° ${dirLabel(cw.winddirection as number)}`
                : ""}
            </div>
          </div>
        </div>
      )}
    </ChainOfThoughtStep>
  );
}

// ── Crypto cards ──────────────────────────────────────────────────────────────

function fmtPrice(n: number): string {
  if (n >= 1000) return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toPrecision(3)}`;
}

function CryptoPriceStep({ group, last }: StepProps) {
  const data = extractToolPartData(group.parts[0]);
  const o = isRecord(data?.output) ? data!.output : {};
  const loading = !isPartDone(group.parts[0]);
  const coins = Array.isArray(o.results) ? o.results : [];

  return (
    <ChainOfThoughtStep
      icon={BarChart3}
      label={
        <span className="text-[15px] font-semibold text-foreground">Crypto Prices</span>
      }
      last={last}
    >
      {loading ? (
        <div className="rounded-xl border border-border/50 bg-card px-4 py-3 text-xs text-muted-foreground shadow-sm">
          Fetching…
        </div>
      ) : typeof o.error === "string" ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs text-destructive/90">
          {o.error}
        </div>
      ) : (
        <div className="divide-y divide-border/40 overflow-hidden rounded-xl border border-border/50 bg-card shadow-sm">
          {(coins as Record<string, unknown>[]).map((c) => {
            const change = c.price_change_percentage_24h as number | undefined;
            const up = typeof change === "number" && change >= 0;
            return (
              <div className="flex items-center gap-3 px-4 py-2.5" key={c.id as string}>
                {c.image ? (
                  <img alt="" className="size-6 shrink-0 rounded-full" src={c.image as string} />
                ) : (
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted/50 font-mono text-[10px]">
                    {String(c.symbol ?? "?").slice(0, 2)}
                  </span>
                )}
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="truncate text-sm font-medium text-foreground">
                    {c.name as string}{" "}
                    <span className="text-muted-foreground/60">{c.symbol as string}</span>
                  </div>
                  {typeof c.market_cap === "number" && c.market_cap > 0 && (
                    <div className="text-[11px] text-muted-foreground/70 tabular-nums">
                      MCap ${(c.market_cap / 1e9).toFixed(1)}B
                    </div>
                  )}
                </div>
                <div className="shrink-0 text-right leading-tight">
                  <div className="font-mono text-sm font-semibold text-foreground tabular-nums">
                    {typeof c.current_price === "number"
                      ? fmtPrice(c.current_price)
                      : "--"}
                  </div>
                  {typeof change === "number" && (
                    <div
                      className={cn(
                        "text-[11px] font-medium tabular-nums",
                        up ? "text-primary" : "text-destructive"
                      )}
                    >
                      {up ? "↑" : "↓"} {Math.abs(change).toFixed(2)}%
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ChainOfThoughtStep>
  );
}

function fearGreedMeta(value: number): { label: string; color: string; pct: number } {
  if (value < 25) return { label: "Extreme Fear", color: "text-destructive", pct: value };
  if (value < 45) return { label: "Fear", color: "text-primary", pct: value };
  if (value < 55) return { label: "Neutral", color: "text-primary", pct: value };
  if (value < 75) return { label: "Greed", color: "text-primary", pct: value };
  return { label: "Extreme Greed", color: "text-primary", pct: value };
}

function FearGreedStep({ group, last }: StepProps) {
  const data = extractToolPartData(group.parts[0]);
  const o = isRecord(data?.output) ? data!.output : {};
  const loading = !isPartDone(group.parts[0]);
  const current = isRecord(o.current) ? o.current : null;
  const value =
    typeof current?.value === "number" ? current.value : Number(current?.value);
  const meta = !Number.isNaN(value) ? fearGreedMeta(value) : null;

  return (
    <ChainOfThoughtStep
      icon={BarChart3}
      label={
        <span className="text-[15px] font-semibold text-foreground">
          Fear &amp; Greed Index
        </span>
      }
      last={last}
    >
      {loading ? (
        <div className="rounded-xl border border-border/50 bg-card px-4 py-3 text-xs text-muted-foreground shadow-sm">
          Fetching…
        </div>
      ) : meta && current ? (
        <div className="rounded-xl border border-border/50 bg-card px-4 py-3 shadow-sm">
          <div className="flex items-baseline gap-2">
            <span
              className={cn(
                "font-mono text-2xl font-semibold leading-none tabular-nums",
                meta.color
              )}
            >
              {value}
            </span>
            <span className="text-xs text-muted-foreground">
              / 100 · {meta.label}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
            <div
              className={cn("h-full rounded-full bg-current", meta.color)}
              style={{ width: `${Math.max(4, meta.pct)}%` }}
            />
          </div>
          {Array.isArray(o.results) && o.results.length > 1 && (
            <div className="mt-1.5 text-[11px] text-muted-foreground/60">
              {o.results.length}-day history
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs text-destructive/90">
          No index data available.
        </div>
      )}
    </ChainOfThoughtStep>
  );
}

function DatetimeStep({ group, last }: StepProps) {
  const { datetime } = resultsFor(group.parts[0]);
  // Two-line display: "Sunday, Aug 24" over "10:32:05 AM IST"
  let dateLine = "";
  let timeLine = "";
  if (datetime) {
    const d = new Date(datetime);
    if (!Number.isNaN(d.getTime())) {
      try {
        dateLine = new Intl.DateTimeFormat("en-US", {
          weekday: "long",
          month: "short",
          day: "numeric",
          year: "numeric",
        }).format(d);
      } catch {
        dateLine = datetime;
      }
      timeLine = new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        timeZoneName: "short",
      }).format(d);
    } else {
      dateLine = datetime;
    }
  }
  return (
    <ChainOfThoughtStep
      icon={Circle}
      label={
        <span className="text-[15px] font-semibold text-foreground">Date &amp; Time</span>
      }
      last={last}
    >
      <div className="rounded-xl border border-border/50 bg-card px-4 py-3 shadow-sm">
        {dateLine ? (
          <div className="flex flex-col gap-0.5 leading-snug">
            <span className="text-sm font-medium text-foreground">{dateLine}</span>
            {timeLine && (
              <span className="font-mono text-lg font-semibold text-foreground/90 tabular-nums">
                {timeLine}
              </span>
            )}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Unavailable</span>
        )}
      </div>
    </ChainOfThoughtStep>
  );
}

// ── Memory card ───────────────────────────────────────────────────────────────

function MemoryStep({ group, last, active }: StepProps) {
  const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
  const data = extractToolPartData(group.parts[0]);
  const o = isRecord(data?.output) ? data!.output : {};
  const loading = !isPartDone(group.parts[0]);
  const isAdd = data?.toolName === "add_memory";
  const note = typeof o.note === "string" ? o.note : "";

  return (
    <ChainOfThoughtStep
      defaultOpen={active}
      icon={Brain}
      iconNode={live ? <Live /> : undefined}
      label={
        <span className="text-[15px] font-semibold text-foreground">
          {isAdd ? "Remembered" : "Forgotten"}
        </span>
      }
      last={last}
    >
      {loading ? (
        <div className="text-xs text-muted-foreground">
          {isAdd ? "Remembering…" : "Forgetting…"}
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">
          {note || "Profile will be updated."}
        </div>
      )}
    </ChainOfThoughtStep>
  );
}

function ReasoningStep({ group, last, active }: StepProps) {
  const [userOpen, setUserOpen] = useState(false);
  const open = active || userOpen;
  const text = String(group.parts[0].text ?? "");
  const narrated = firstLine(text) || "Thinking";
  return (
    <ChainOfThoughtStep
      collapsible={Boolean(text.trim())}
      icon={Lightbulb}
      iconNode={active ? <Live /> : undefined}
      label={active ? "Thinking" : narrated}
      labelMuted
      last={last}
      onOpenChange={setUserOpen}
      open={open}
    >
      {text.trim() && (
        <div className="whitespace-pre-wrap break-words text-xs italic leading-relaxed text-muted-foreground">
          {text}
        </div>
      )}
    </ChainOfThoughtStep>
  );
}

function FailureNote({ group, last }: { group: TimelineGroup; last: boolean }) {
  const failure = groupError(group);
  if (!failure) return null;
  return (
    <div className="relative pl-6">
      {!last && (
        <span className="absolute inset-y-0 left-2 -mx-px w-px bg-border" />
      )}
      <p className="flex items-start gap-1.5 py-1 text-xs text-destructive/90">
        <span className="mt-px size-3.5 shrink-0">!</span>
        <span className="min-w-0 flex-1">{failure}</span>
      </p>
    </div>
  );
}

type StepProps = {
  group: TimelineGroup;
  last: boolean;
  active: boolean;
};

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null;
}

const NODE_BY_KIND: Partial<Record<string, (p: StepProps) => React.ReactElement | null>> = {
  search: ResultStep,
  retrieve: ResultStep,
  academic: ResultStep,
  code: ResultStep,
  sandbox: SandboxStep,
  datetime: DatetimeStep,
  weather: WeatherStep,
  memory: MemoryStep,
  reasoning: ReasoningStep,
};

// ── Root ──────────────────────────────────────────────────────────────────────

export function ToolTimeline({
  parts,
  isStreaming = false,
}: {
  parts: any[];
  isStreaming?: boolean;
}) {
  const groups = useMemo(
    () => groupTimelineParts(parts as TimelinePart[]),
    [parts]
  );
  const isLoadingAny = groups.some((g) => g.parts.some((p) => !isPartDone(p)));
  const working = isStreaming || isLoadingAny;
  const [userOpen, setUserOpen] = useState<boolean | null>(null);

  if (groups.length === 0) {
    if (!isStreaming) return null;
    return (
      <div className="not-prose my-2 mb-3 w-full rounded-2xl border border-border/50 bg-card/30 px-3.5 py-3 shadow-sm">
        <WorkingStep />
      </div>
    );
  }

  const open = userOpen ?? working;

  const lastIdx = groups.length - 1;
  const doneCount = groups.filter((g) => g.parts.every(isPartDone)).length;
  const currentGroup = [...groups]
    .reverse()
    .find((g) => g.parts.some((p) => !isPartDone(p)));
  const headerIcon = working ? (
    <Live />
  ) : (
    <CircleCheck className="size-4 shrink-0 text-primary" strokeWidth={2.25} />
  );
  const summary = working
    ? `${doneCount}/${groups.length} steps`
    : summarize(groups).join(" · ");
  const headerLabel = working
    ? `${ACTION_BY_KIND[currentGroup?.kind ?? "other"]}…`
    : summary;

  return (
    <ChainOfThought
      className="mb-3 space-y-0 rounded-2xl border border-border/50 bg-card/30 px-3.5 py-3 shadow-sm"
      onOpenChange={(v) => setUserOpen(v)}
      open={open}
    >
      <ChainOfThoughtHeader className="font-medium text-foreground" icon={headerIcon}>
        <span className="flex min-w-0 items-center gap-2 text-[15px]">
          <span className="truncate">{headerLabel}</span>
          {working && (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {summary}
            </span>
          )}
        </span>
      </ChainOfThoughtHeader>

      <ChainOfThoughtContent className="mt-3 space-y-3">
        {groups.map((g, i) => {
          // Dedicated cards for these tools instead of generic rows.
          const firstTool = extractToolPartData(g.parts[0])?.toolName;
          const Node =
            g.kind === "crypto" && firstTool === "fear_greed_index"
              ? FearGreedStep
              : g.kind === "crypto" && firstTool === "crypto_price"
                ? CryptoPriceStep
                : NODE_BY_KIND[g.kind];
          const rendered = Node ? (
            <Node active={working} group={g} last={i === lastIdx} />
          ) : null;
          return (
            <div
              className="animate-in fade-in slide-in-from-bottom-1 py-1 duration-200 motion-reduce:animate-none"
              key={g.key}
              style={{ animationDelay: `${Math.min(i, 6) * 30}ms` }}
            >
              {rendered}
              <FailureNote group={g} last={i === lastIdx} />
            </div>
          );
        })}
        {working && <WorkingStep />}
      </ChainOfThoughtContent>
    </ChainOfThought>
  );
}
