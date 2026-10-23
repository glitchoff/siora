"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "#/lib/utils";
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Sun,
  Lightbulb,
  Terminal,
  FilePlus,
  FileEdit,
  FileText,
  Puzzle,
  Search,
  Link2,
  ListChecks,
  GraduationCap,
  Code2,
  Clapperboard,
  Trophy,
  BarChart3,
  Clock,
  Brain,
  Circle,
  Loader2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  ChainOfThought,
  ChainOfThoughtContent,
  ChainOfThoughtHeader,
  ChainOfThoughtStep,
  ChainOfThoughtSearchResult,
  ChainOfThoughtSearchResults,
} from "./chain-of-thought";
import { ResultRow } from "./search-results";
import {
  AnimeCardGrid,
  AnimeDetailCard,
} from "./tool-renderers-entertainment";
import {
  extractToolPartData,
  extractUnifiedResults,
  getQueryPills,
  arr,
} from "./tool-part-utils";
import {
  groupError,
  groupTimelineParts,
  isPartDone,
  summarize,
  type TimelineGroup,
  type TimelinePart,
  type TimelineKind,
} from "./tool-timeline-parts";

// ── Per-kind icons ────────────────────────────────────────────────────────────

export const KIND_ICON: Record<TimelineKind, LucideIcon> = {
  search: Search,
  retrieve: Link2,
  academic: GraduationCap,
  code: Code2,
  entertainment: Clapperboard,
  sports: Trophy,
  crypto: BarChart3,
  sandbox: Terminal,
  datetime: Clock,
  weather: CloudSun,
  memory: Brain,
  mcp: Puzzle,
  reasoning: Lightbulb,
  other: Circle,
};

/** Most frequent kind, so the header icon reflects what the group actually did. */
export function pickDominantKind(groups: TimelineGroup[]): TimelineKind {
  if (groups.length === 0) return "other";
  const tally = new Map<TimelineKind, number>();
  for (const g of groups) tally.set(g.kind, (tally.get(g.kind) ?? 0) + 1);
  let best: TimelineKind = groups[0].kind;
  let bestCount = 0;
  for (const [kind, count] of tally) {
    if (count > bestCount) {
      best = kind;
      bestCount = count;
    }
  }
  return best;
}

const SANDBOX_ICON: Record<string, LucideIcon> = {
  sandbox_bash: Terminal,
  sandbox_create_file: FilePlus,
  sandbox_str_replace: FileEdit,
  sandbox_view: FileText,
  sandbox_load_skills: Puzzle,
};

// ── Live loader ───────────────────────────────────────────────────────────────

export const ACTION_BY_KIND: Record<TimelineKind, string> = {
  search: "Searching the web",
  retrieve: "Reading sources",
  academic: "Searching papers",
  code: "Searching code",
  entertainment: "Looking up titles",
  sports: "Checking scores",
  crypto: "Pulling market data",
  sandbox: "Running code",
  datetime: "Checking the time",
  weather: "Checking the weather",
  memory: "Checking memory",
  mcp: "Loading connector",
  reasoning: "Thinking",
  other: "Working",
};

export function Live() {
  return (
    <span className="shrink-0 grid grid-cols-3 gap-[3px] w-4 h-4">
      {Array.from({ length: 9 }).map((_, i) => (
        <span
          key={i}
          className="w-[3px] h-[3px] rounded-full bg-primary animate-pulse"
          style={{ animationDelay: `${i * 90}ms` }}
        />
      ))}
    </span>
  );
}

// ── Compacted AI step tail ──────────────────────────────────────────────────

export function WorkingStep() {
  return (
    <ChainOfThoughtStep
      last
      iconNode={
        <span className="flex shrink-0 items-center gap-[3px]" aria-label="working">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="size-1.5 rounded-full bg-muted-foreground/50 animate-pulse"
              style={{ animationDelay: `${i * 200}ms` }}
            />
          ))}
        </span>
      }
      label={<span />}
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
  results: ReturnType<typeof extractUnifiedResults>;
  scroll?: boolean;
}) {
  if (results.length === 0) return null;
  const list = (
    <div className="divide-y divide-border/60 overflow-hidden rounded-xl border bg-card/10">
      {results.map((r, i) => (
        <ResultRow key={i} result={r} icon={<span className="size-3" />} />
      ))}
    </div>
  );
  if (!scroll) return list;
  // Compact scrollable box when a step carries many results
  return (
    <div
      className={cn(
        "not-prose overflow-y-auto pr-1",
        "[scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5",
        "[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border",
      )}
      style={{ maxHeight: 264 }}
    >
      {list}
    </div>
  );
}

function displayToolName(name: string) {
  return name
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Sandbox inline renderer (miniscira's run-code/bash look) ─────────────────

function basename(path: string) {
  return path.split(/[/\\]/).filter(Boolean).pop() ?? path;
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

// Live write-file stream: plain <pre>, autoscroll pinned to bottom, no lag.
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
      <div className="flex items-center gap-2 rounded-lg border border-border/50 bg-card px-3 py-2 shadow-sm font-mono text-xs">
        <span className="shrink-0 select-none text-muted-foreground">writing</span>
        <span className="min-w-0 flex-1 truncate text-foreground">{path}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {text.length.toLocaleString()} chars
        </span>
      </div>
      <div
        ref={boxRef}
        onScroll={onScroll}
        className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/60 p-2.5 font-mono text-xs leading-relaxed text-foreground [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border"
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
  const input = data.input as Record<string, unknown>;
  const output = data.output as Record<string, unknown> | undefined;
  const loading = !isPartDone(part);

  if (data.toolName === "sandbox_bash") {
    const command: string = String(input?.command ?? "");
    const stdout: string = String(output?.output ?? "");
    const stderr: string = String(output?.error ?? "");
    const exitCode: number | undefined = output?.exitCode as number | undefined;
    return (
      <div className="space-y-2">
        <div className="rounded-lg border border-border/50 bg-card px-3 py-2 shadow-sm font-mono text-xs text-foreground">
          <span className="mr-1.5 text-muted-foreground select-none">$</span>
          {command}
        </div>
        {stdout && <CodeBlock text={stdout} />}
        {stderr && <CodeBlock text={stderr} destructive />}
        {!loading && !stdout && !stderr && exitCode !== undefined && (
          <div className="text-muted-foreground text-xs">exit code {exitCode}</div>
        )}
      </div>
    );
  }

  const isView = data.toolName === "sandbox_view";
  const content: string = String(output?.content ?? "");
  const message: string = String(
    (output as Record<string, unknown>)?.message ?? ""
  );

  if (data.toolName === "sandbox_create_file" && loading) {
    const streaming = String(input?.content ?? "");
    if (streaming) {
      return (
        <StreamingWriteBox
          text={streaming}
          path={String(input?.path ?? "")}
        />
      );
    }
  }

  if (isView) {
    if (loading) return null;
    if (content) return <CodeBlock text={content} />;
    return <div className="text-muted-foreground text-xs">empty</div>;
  }

  if (data.toolName === "sandbox_load_skills") {
    const requested = Array.isArray(input?.names)
      ? input.names.map(String).filter(Boolean)
      : [];
    const rawSkills = output?.skills;
    const entries: [string, string][] =
      rawSkills && typeof rawSkills === "object" && !Array.isArray(rawSkills)
        ? Object.entries(rawSkills).map(([k, v]) => [
            k,
            typeof v === "string" ? v : "",
          ])
        : [];
    const loaded = entries.map(([k]) => k);
    const shown = loaded.length > 0 ? loaded : requested;
    // Pure frontmatter, verbatim — skills without one contribute nothing.
    const fmBlocks = entries
      .map(([, md]) => {
        const fence = /^---\s*[\r\n]+([\s\S]*?)[\r\n]+---/.exec(md.trim());
        if (!fence) return "";
        const fm = fence[1].trim();
        return fm.length > 600 ? `---\n${fm.slice(0, 600)}\n… [truncated]\n---` : `---\n${fm}\n---`;
      })
      .filter(Boolean)
      .join("\n\n");
    return (
      <div className="space-y-2">
        {shown.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {shown.map((s) => (
              <span
                key={s}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md border border-border/50 px-1.5 py-0.5 font-mono text-[11px]",
                  loading
                    ? "bg-muted/20 text-muted-foreground"
                    : "bg-muted/40 text-foreground/80",
                )}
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
        {loading && (
          <div className="text-muted-foreground text-xs">Downloading…</div>
        )}
        {!loading && fmBlocks && <CodeBlock text={fmBlocks} />}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border/50 bg-card px-3 py-2 shadow-sm text-muted-foreground text-xs">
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
    ? input.names.map(String).filter(Boolean)
    : [];
  if (names.length > 0) return names.join(", ");
  return basename(String(input.path ?? ""));
}

function SandboxStep({ group, last, active }: StepProps) {
  const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
  const part = group.parts[0];
  const data = extractToolPartData(part);
  const toolName = data?.toolName ?? "";
  const arg = sandboxStepArg((data?.input as Record<string, unknown>) ?? {});

  let labelText = LABEL_NICE[toolName] ?? toolName;
  let showArg = arg;
  if (toolName === "sandbox_load_skills") {
    showArg = "";
    const done = data ? isPartDone(part) : false;
    if (!done) {
      labelText = "Loading skills…";
    } else {
      const rawSkills = (data?.output as Record<string, unknown> | undefined)
        ?.skills;
      const loadedNames =
        rawSkills && typeof rawSkills === "object" && !Array.isArray(rawSkills)
          ? Object.keys(rawSkills)
          : [];
      const requested = Array.isArray(
        (data?.input as Record<string, unknown>)?.names,
      )
        ? ((data!.input as Record<string, unknown>).names as unknown[])
            .map(String)
            .filter(Boolean)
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
      last={last}
      icon={SANDBOX_ICON[toolName] ?? Terminal}
      iconNode={live ? <Live /> : undefined}
      label={
        <span className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold text-foreground">
          <span className="truncate">{labelText}</span>
          {showArg && (
            <span className="truncate font-mono text-muted-foreground text-xs">
              {showArg}
            </span>
          )}
        </span>
      }
      defaultOpen={active}
    >
      <SandboxStepContent part={part} />
    </ChainOfThoughtStep>
  );
}

// ── Research steps ────────────────────────────────────────────────────────────

const CARD_TOOLS = new Set([
  "search_anime",
  "get_seasonal_anime",
  "get_top_anime",
  "search_manga",
  "get_top_manga",
]);

function listResultsFor(part: TimelinePart) {
  const data = extractToolPartData(part);
  if (!data) return { results: [], rawItems: [], rawDetail: null, datetime: "", error: "" };
  const o = data.output && typeof data.output === "object" ? data.output : null;
  const error = o && typeof (o as any).error === "string" ? (o as any).error : "";
  let rawItems: Record<string, unknown>[] = [];
  // TMDB trending lists → poster-card shape (reuse AnimeCardGrid).
  if (data.toolName === "trending_movies" || data.toolName === "trending_tv") {
    const isMovies = data.toolName === "trending_movies";
    rawItems = arr<any>((o as any)?.results).map((t) => ({
      mal_id: t.id,
      title: t.name || t.title,
      title_english: t.name || t.title,
      type: isMovies ? "Movie" : "TV",
      score: t.rating,
      year: t.year,
      image: t.poster,
      url: `https://www.themoviedb.org/${isMovies ? "movie" : "tv"}/${t.id}`,
    }));
  } else if (CARD_TOOLS.has(data.toolName) && o) {
    rawItems = arr<Record<string, unknown>>((o as any).results);
  }
  const rawDetail =
    (data.toolName === "get_anime_details" || data.toolName === "get_manga_details") &&
    o &&
    !(o as any).error
      ? o
      : null;
  let datetime = "";
  if (data.toolName === "datetime" && o) {
    const raw = (o as any).datetime ?? (o as any).date ?? (o as any).time;
    if (raw) {
      try {
        const d = new Date(raw);
        if (!isNaN(d.getTime())) {
          datetime = new Intl.DateTimeFormat("en-US", {
            weekday: "short",
            year: "numeric",
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            timeZone: (o as any).timezone || undefined,
            timeZoneName: "short",
          }).format(d);
        } else datetime = raw;
      } catch {
        datetime = raw;
      }
    }
  }
  return { results: extractUnifiedResults(data), rawItems, rawDetail, datetime, error };
}

function ResultStep({ group, last, active }: StepProps) {
  const [userOpen, setUserOpen] = useState(() => Boolean(active));
  const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
  const open = userOpen;
  const data = extractToolPartData(group.parts[0])!;
  const labelText = displayToolName(data.toolName);
  // Pills that merely repeat the step label add noise — drop them.
  const queries = getQueryPills(data).filter(
    (q) => q.toLowerCase() !== labelText.toLowerCase(),
  );
  const isRetrieve = data.toolName === "retrieve" || data.toolName === "basic_retrieve";
  // For retrieved pages, show the actual page text instead of a list of URLs.
  const retrieveResults = isRetrieve
    ? arr<any>((data.output as Record<string, unknown> | undefined)?.results)
    : [];
  const pageText = retrieveResults
    .map((r) => r.content as string | null)
    .filter(Boolean)
    .join("\n\n---\n\n");
  const retrieveErrors = retrieveResults
    .map((r) => r.error as string | null)
    .filter(Boolean) as string[];
  const results = listResultsFor(group.parts[0]).results;
  const n = results.length;
  const Icon = KIND_ICON[group.kind] ?? Search;
  return (
    <ChainOfThoughtStep
      last={last}
      icon={Icon}
      iconNode={live ? <Live /> : undefined}
      label={<span className="truncate">{labelText}</span>}
      open={open}
      onOpenChange={setUserOpen}
      collapsible
    >
      <QueryBadges queries={queries} />
      {isRetrieve ? (
        <>
          {!data.output && <p className="text-muted-foreground text-xs">Fetching page…</p>}
          {pageText && <CodeBlock text={pageText} />}
          {retrieveErrors.map((e, i) => (
            <p key={i} className="flex items-start gap-1.5 text-destructive/90 text-xs">
              <span className="mt-px size-3 shrink-0">!</span>
              {e}
            </p>
          ))}
        </>
      ) : (
        <>
          {n > 0 && (
            <p className="text-muted-foreground text-xs">
              {n} result{n === 1 ? "" : "s"}
            </p>
          )}
          <ResultList results={results} scroll={n > 5} />
        </>
      )}
    </ChainOfThoughtStep>
  );
}

function EntertainmentStep({ group, last, active }: StepProps) {
  const [userOpen, setUserOpen] = useState(() => Boolean(active));
  const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
  const open = userOpen;
  const data = extractToolPartData(group.parts[0])!;
  const labelText = displayToolName(data.toolName);
  // Pills that merely repeat the step label add noise — drop them.
  const queries = getQueryPills(data).filter(
    (q) => q.toLowerCase() !== labelText.toLowerCase(),
  );
  const listData = listResultsFor(group.parts[0]);
  const Icon = KIND_ICON[group.kind] ?? Search;
  return (
    <ChainOfThoughtStep
      last={last}
      icon={Icon}
      iconNode={live ? <Live /> : undefined}
      label={<span className="truncate">{labelText}</span>}
      open={open}
      onOpenChange={setUserOpen}
      collapsible
    >
      <QueryBadges queries={queries} />
      {listData.rawDetail ? (
        <AnimeDetailCard a={listData.rawDetail as any} />
      ) : listData.rawItems.length > 0 ? (
        <AnimeCardGrid items={listData.rawItems as any} disableScroll={active} />
      ) : listData.error ? (
        <p className="text-destructive/90 text-xs">{listData.error}</p>
      ) : null}
    </ChainOfThoughtStep>
  );
}

// ── Cricket card ──────────────────────────────────────────────────────────────

function CricketStep({ group, last }: StepProps) {
  const data = extractToolPartData(group.parts[0])!;
  const o = (data.output ?? {}) as Record<string, any>;
  const loading = !isPartDone(group.parts[0]);
  const toolName = data.toolName;
  const rows = listResultsFor(group.parts[0]).results;

  let header = "Cricket";
  if (toolName === "get_cricket_scores") {
    const live = arr<any>(o.liveMatches).length;
    const recent = arr<any>(o.recentMatches).length;
    const up = arr<any>(o.upcomingMatches).length;
    header = ["Cricket Scores", live && `${live} live`, recent && `${recent} recent`, up && `${up} upcoming`]
      .filter(Boolean)
      .join(" · ");
  } else if (toolName === "get_cricket_match_details") {
    const md = o.matchDetails;
    header = [md?.matchDesc ?? "Match Details", md?.status].filter(Boolean).join(" · ");
  } else if (toolName === "get_cricket_match_commentary") {
    header = "Cricket Commentary";
  }

  return (
    <ChainOfThoughtStep
      last={last}
      icon={Trophy}
      label={<span className="text-[15px] font-semibold text-foreground">{header}</span>}
      open
    >
      {loading ? (
        <div className="rounded-xl border border-border/50 bg-card px-4 py-3 text-muted-foreground text-xs shadow-sm">
          Fetching…
        </div>
      ) : o.error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-destructive/90 text-xs">
          {String(o.error)}
        </div>
      ) : toolName === "get_cricket_match_details" && o.matchDetails?.venue ? (
        <div className="mb-1.5 rounded-lg border border-border/30 bg-muted/20 px-3 py-1.5 text-[11px] text-muted-foreground">
          {o.matchDetails.venue}
        </div>
      ) : null}
      {rows.length > 0 ? <ResultList results={rows} scroll={rows.length > 5} /> : null}
    </ChainOfThoughtStep>
  );
}

// ── Weather card ──────────────────────────────────────────────────────────────

const WMO: Record<number, { label: string; icon: LucideIcon }> = {
  0: { label: "Clear sky", icon: Sun },
  1: { label: "Mainly clear", icon: Sun },
  2: { label: "Partly cloudy", icon: CloudSun },
  3: { label: "Overcast", icon: Cloud },
  45: { label: "Foggy", icon: CloudFog },
  48: { label: "Freezing fog", icon: CloudFog },
  51: { label: "Light drizzle", icon: CloudDrizzle },
  53: { label: "Drizzle", icon: CloudDrizzle },
  55: { label: "Heavy drizzle", icon: CloudDrizzle },
  61: { label: "Light rain", icon: CloudRain },
  63: { label: "Rain", icon: CloudRain },
  65: { label: "Heavy rain", icon: CloudRain },
  71: { label: "Light snow", icon: CloudSnow },
  73: { label: "Snow", icon: CloudSnow },
  75: { label: "Heavy snow", icon: CloudSnow },
  80: { label: "Rain showers", icon: CloudRain },
  81: { label: "Rain showers", icon: CloudRain },
  82: { label: "Violent showers", icon: CloudRain },
  95: { label: "Thunderstorm", icon: CloudLightning },
  96: { label: "Thunderstorm, hail", icon: CloudLightning },
  99: { label: "Thunderstorm, hail", icon: CloudLightning },
};

function WeatherStep({ group, last }: StepProps) {
  const data = extractToolPartData(group.parts[0])!;
  const o = (data.output ?? {}) as Record<string, any>;
  const loading = !isPartDone(group.parts[0]);
  // New tool returns a flat object; older persisted messages carry the raw
  // Open-Meteo payload nested under current_weather.
  const cw = (o.current_weather ?? o) as Record<string, any>;
  const cond = WMO[cw.weathercode as number] ?? { label: "Unknown", icon: CloudSun };
  const CondIcon = cond.icon;
  const input = data.input as Record<string, any>;
  const location =
    typeof o.location === "string" && o.location
      ? o.location
      : typeof input?.location === "string" && input.location
        ? input.location
        : typeof o.latitude === "number" && typeof o.longitude === "number"
          ? `${o.latitude.toFixed(2)}, ${o.longitude.toFixed(2)}`
          : typeof input?.latitude === "number" && typeof input?.longitude === "number"
            ? `${input.latitude.toFixed(2)}, ${input.longitude.toFixed(2)}`
            : "";
  return (
    <ChainOfThoughtStep
      last={last}
      icon={CloudSun}
      label={
        <span className="text-[15px] font-semibold text-foreground">
          Weather{location ? ` · ${location}` : ""}
        </span>
      }
      open
    >
      {loading ? (
        <div className="rounded-xl border border-border/50 bg-card px-4 py-3 text-muted-foreground text-xs shadow-sm">
          Fetching…
        </div>
      ) : o.error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-destructive/90 text-xs">
          {String(o.error)}
        </div>
      ) : (
        <div className="flex items-center gap-4 rounded-xl border border-border/50 bg-card px-4 py-3 shadow-sm">
          <CondIcon className="size-9 shrink-0 text-info" strokeWidth={1.5} />
          <div className="min-w-0 flex-1">
            <div className="font-mono text-2xl font-semibold tabular-nums leading-none text-foreground">
              {cw.temperature != null ? `${Math.round(cw.temperature as number)}°C` : "--"}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{cond.label}</div>
          </div>
          <div className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
            <div>{cw.windspeed != null ? `${Math.round(cw.windspeed as number)} km/h` : ""}</div>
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

function dirLabel(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(deg / 45) % 8];
}

// ── Crypto price card ────────────────────────────────────────────────────────

function fmtPrice(n: number): string {
  if (n >= 1000) return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toPrecision(3)}`;
}

function CryptoPriceStep({ group, last }: StepProps) {
  const data = extractToolPartData(group.parts[0])!;
  const o = (data.output ?? {}) as Record<string, any>;
  const loading = !isPartDone(group.parts[0]);
  const coins = Array.isArray(o.results) ? o.results : [];
  return (
    <ChainOfThoughtStep
      last={last}
      icon={BarChart3}
      label={<span className="text-[15px] font-semibold text-foreground">Crypto Prices</span>}
      open
    >
      {loading ? (
        <div className="rounded-xl border border-border/50 bg-card px-4 py-3 text-muted-foreground text-xs shadow-sm">
          Fetching…
        </div>
      ) : o.error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-destructive/90 text-xs">
          {String(o.error)}
        </div>
      ) : (
        <div className="divide-y divide-border/40 overflow-hidden rounded-xl border border-border/50 bg-card shadow-sm">
          {coins.map((c: any) => {
            const change = c.price_change_percentage_24h;
            const up = typeof change === "number" && change >= 0;
            return (
              <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                {c.image ? (
                  <img src={c.image} alt="" className="size-6 shrink-0 rounded-full" />
                ) : (
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted/50 font-mono text-[10px]">
                    {(c.symbol ?? "?").slice(0, 2)}
                  </span>
                )}
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-sm font-medium text-foreground truncate">
                    {c.name} <span className="text-muted-foreground/60">{c.symbol}</span>
                  </div>
                  {c.market_cap != null && c.market_cap > 0 && (
                    <div className="text-[11px] text-muted-foreground/70 tabular-nums">
                      MCap ${(c.market_cap / 1e9).toFixed(1)}B
                    </div>
                  )}
                </div>
                <div className="shrink-0 text-right leading-tight">
                  <div className="font-mono text-sm font-semibold tabular-nums text-foreground">
                    {typeof c.current_price === "number" ? fmtPrice(c.current_price) : "--"}
                  </div>
                  {typeof change === "number" && (
                    <div
                      className={cn(
                        "text-[11px] font-medium tabular-nums",
                        up ? "text-success" : "text-destructive",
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

// ── Fear & Greed card ─────────────────────────────────────────────────────────

function fearGreedMeta(value: number): { label: string; color: string; pct: number } {
  if (value < 25) return { label: "Extreme Fear", color: "text-destructive", pct: value };
  if (value < 45) return { label: "Fear", color: "text-warning", pct: value };
  if (value < 55) return { label: "Neutral", color: "text-warning", pct: value };
  if (value < 75) return { label: "Greed", color: "text-success", pct: value };
  return { label: "Extreme Greed", color: "text-success", pct: value };
}

function FearGreedStep({ group, last }: StepProps) {
  const data = extractToolPartData(group.parts[0])!;
  const o = (data.output ?? {}) as Record<string, unknown>;
  const loading = !isPartDone(group.parts[0]);
  const current = o.current as Record<string, unknown> | null;
  const value = typeof current?.value === "number" ? current.value : Number(current?.value);
  const meta = !isNaN(value) ? fearGreedMeta(value) : null;
  return (
    <ChainOfThoughtStep
      last={last}
      icon={BarChart3}
      label={<span className="text-[15px] font-semibold text-foreground">Fear &amp; Greed Index</span>}
      open
    >
      {loading ? (
        <div className="rounded-xl border border-border/50 bg-card px-4 py-3 text-muted-foreground text-xs shadow-sm">
          Fetching…
        </div>
      ) : meta && current ? (
        <div className="rounded-xl border border-border/50 bg-card px-4 py-3 shadow-sm">
          <div className="flex items-baseline gap-2">
            <span className={`font-mono text-2xl font-semibold tabular-nums leading-none ${meta.color}`}>
              {value}
            </span>
            <span className="text-xs text-muted-foreground">/ 100 · {meta.label}</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
            <div
              className={cn("h-full rounded-full bg-current", meta.color)}
              style={{ width: `${Math.max(4, meta.pct)}%` }}
            />
          </div>
          {(o.results as any[])?.length > 1 && (
            <div className="mt-1.5 text-[11px] text-muted-foreground/60">
              {(o.results as any[]).length}-day history
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-destructive/90 text-xs">
          No index data available.
        </div>
      )}
    </ChainOfThoughtStep>
  );
}

function DatetimeStep({ group, last }: StepProps) {
  const part = group.parts[0];
  const { datetime } = listResultsFor(part);
  // Two-line display: "Sunday, Aug 24" over "10:32:05 AM IST"
  let dateLine = "";
  let timeLine = "";
  if (datetime) {
    const d = new Date(datetime);
    if (!isNaN(d.getTime())) {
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
      last={last}
      icon={Clock}
      label={
        <span className="text-[15px] font-semibold text-foreground">Date &amp; Time</span>
      }
      open
    >
      <div className="rounded-xl border border-border/50 bg-card px-4 py-3 shadow-sm">
        {dateLine ? (
          <div className="flex flex-col gap-0.5 leading-snug">
            <span className="text-sm font-medium text-foreground">{dateLine}</span>
            {timeLine && (
              <span className="font-mono text-lg font-semibold tabular-nums text-foreground/90">
                {timeLine}
              </span>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground text-xs">Unavailable</span>
        )}
      </div>
    </ChainOfThoughtStep>
  );
}

// ── Memory card ───────────────────────────────────────────────────────────────

function MemoryStep({ group, last, active }: StepProps) {
  const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
  const data = extractToolPartData(group.parts[0])!;
  const input = (data.input ?? {}) as Record<string, unknown>;
  const loading = !isPartDone(group.parts[0]);
  const isAdd = data.toolName === "add_memory";
  // The memory itself lives on the *input* (`content` / `topic`). The output
  // note is a fixed string ("Memory will be saved.") and says nothing useful.
  const subject = String(
    (isAdd ? input.content : input.topic) ?? "",
  ).trim();
  const failed = data.state === "output-error";

  return (
    <ChainOfThoughtStep
      last={last}
      icon={Brain}
      iconNode={live ? <Live /> : undefined}
      label={
        <span className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold text-foreground">
          <span className="shrink-0">{isAdd ? "Remembered" : "Forgotten"}</span>
          {subject && (
            <span className="truncate font-normal text-muted-foreground text-xs">
              {subject}
            </span>
          )}
        </span>
      }
      defaultOpen={active}
    >
      {loading ? (
        <div className="text-muted-foreground text-xs">
          {isAdd ? "Remembering…" : "Forgetting…"}
        </div>
      ) : failed ? (
        <div className="text-destructive/90 text-xs">
          {data.errorText || "Memory update failed."}
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">
          {isAdd ? "Saved to your profile." : "Removed from your profile."}
        </div>
      )}
    </ChainOfThoughtStep>
  );
}

function McpStep({ group, last, active }: StepProps) {
  const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
  const data = extractToolPartData(group.parts[0])!;
  const input = data.input as Record<string, unknown> | undefined;
  const output = data.output as Record<string, unknown> | undefined;
  // Prefer the connector's display name from the tool output; the input only
  // carries the raw server id.
  const name = String(output?.name ?? "") || String(input?.id ?? input?.serverId ?? "");
  const loading = !isPartDone(group.parts[0]);

  return (
    <ChainOfThoughtStep
      last={last}
      icon={Puzzle}
      iconNode={live ? <Live /> : undefined}
      label={
        <span className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold text-foreground">
          <span className="truncate">{loading ? "Loading connector" : "Connector loaded"}</span>
          {name && (
            <span className="truncate font-mono text-muted-foreground text-xs">{name}</span>
          )}
        </span>
      }
      defaultOpen={active}
    >
      <McpStepContent part={group.parts[0]} />
    </ChainOfThoughtStep>
  );
}

function McpStepContent({ part }: { part: TimelinePart }) {
  const data = extractToolPartData(part);
  if (!data) return null;
  const loading = !isPartDone(part);
  if (loading) {
    return <div className="text-muted-foreground text-xs">Connecting…</div>;
  }
  const tools = String((data.output as Record<string, unknown> | undefined)?.available_tools ?? "")
    .split("\n")
    .map((line) => line.replace(/^-\s*/, "").trim())
    .filter(Boolean);
  return (
    <div className="space-y-1.5">
      {tools.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {tools.map((t) => (
            <span
              key={t}
              className="inline-flex items-center rounded-md border border-border/50 bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] text-foreground/80"
            >
              {t}
            </span>
          ))}
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">No tools exposed by this connector.</div>
      )}
    </div>
  );
}

function ReasoningStep({ group, last, active }: StepProps) {
  const [userOpen, setUserOpen] = useState(() => Boolean(active));
  const open = userOpen;
  const text = String(group.parts[0].text ?? "");
  const firstLine = text.trim().split("\n").find(Boolean) ?? "Thinking";
  const narrated = firstLine.length > 90 ? `${firstLine.slice(0, 90)}…` : firstLine;
  return (
    <ChainOfThoughtStep
      last={last}
      icon={Lightbulb}
      iconNode={active ? <Live /> : undefined}
      label={active ? "Thinking" : narrated}
      labelMuted
      open={open}
      onOpenChange={setUserOpen}
      collapsible={Boolean(text.trim())}
    >
      {text.trim() && (
        <div className="whitespace-pre-wrap text-muted-foreground text-xs italic leading-relaxed">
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
      {!last && <span className="absolute inset-y-0 left-2 -mx-px w-px bg-border" />}
      <p className="flex items-start gap-1.5 py-1 text-destructive/90 text-xs">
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

const NODE_BY_KIND: Partial<Record<string, (p: StepProps) => JSX.Element>> = {
  search: ResultStep,
  retrieve: ResultStep,
  academic: ResultStep,
  code: ResultStep,
  sports: ResultStep,
  crypto: ResultStep,
  entertainment: EntertainmentStep,
  sandbox: SandboxStep,
  datetime: DatetimeStep,
  weather: WeatherStep,
  memory: MemoryStep,
  mcp: McpStep,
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
  const groups = useMemo(() => groupTimelineParts(parts as TimelinePart[]), [parts]);
  const isLoadingAny = groups.some((g) => g.parts.some((p) => !isPartDone(p)));
  const working = isStreaming || isLoadingAny;
  // Decouple the controlled `open` from the derived `working` flag: feeding a
  // value that changes every render into the controlled collapsible (via
  // useControllableState) makes it call onOpenChange -> setUserOpen -> new open
  // -> render -> loop. Instead, auto-open ONCE when work begins, then hand
  // control to the user so the controlled prop stays stable.
  const [userOpen, setUserOpen] = useState<boolean>(false);
  const wasWorking = useRef(false);
  const setOpen = useCallback((v: boolean) => setUserOpen(v), []);
  useEffect(() => {
    if (working && !wasWorking.current) {
      setUserOpen(true)
      wasWorking.current = true
    } else if (!working) {
      wasWorking.current = false
    }
  }, [working]);

  if (groups.length === 0) {
    if (!isStreaming) return null;
    return (
      <div className="not-prose my-2 mb-3 w-full rounded-2xl border border-border/50 bg-card/30 px-3.5 py-3 shadow-sm">
        <WorkingStep />
      </div>
    );
  }

  const open = userOpen;

  const doneCount = groups.filter((g) => g.parts.every(isPartDone)).length;
  const currentGroup = [...groups].reverse().find((g) => g.parts.some((p) => !isPartDone(p)));
  const dominantKind = pickDominantKind(groups);
  const HeaderIcon = KIND_ICON[dominantKind] ?? ListChecks;
  const headerIcon = working ? (
    <Live />
  ) : (
    <HeaderIcon className="size-4 shrink-0 text-muted-foreground" />
  );
  const summary = working
    ? `${doneCount}/${groups.length} steps`
    : summarize(groups).join(" · ");
  const headerLabel = working
    ? `${ACTION_BY_KIND[currentGroup?.kind ?? "other"]}…`
    : summary;

  return (
    <ChainOfThought
      open={open}
      onOpenChange={setOpen}
      className="mb-3 space-y-0 rounded-2xl border border-border/50 bg-card/30 px-3.5 py-3 shadow-sm"
    >
      <ChainOfThoughtHeader className="font-medium text-foreground" icon={headerIcon}>
        <span className="flex min-w-0 items-center gap-2 text-[15px]">
          <span className="truncate">{headerLabel}</span>
          {working && (
            <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
              {summary}
            </span>
          )}
        </span>
      </ChainOfThoughtHeader>

      <ChainOfThoughtContent className="mt-3 space-y-3">
        <ToolTimelineSteps groups={groups} working={working} />
      </ChainOfThoughtContent>
    </ChainOfThought>
  );
}

/** The step list itself, shared by every group shell/variant. */
export function ToolTimelineSteps({
  groups,
  working,
  className,
}: {
  groups: TimelineGroup[];
  working: boolean;
  className?: string;
}) {
  const lastIdx = groups.length - 1;
  return (
    <div className={cn("space-y-3", className)}>
      {groups.map((g, i) => {
        // Dedicated cards for these tools instead of generic rows.
        const firstTool = extractToolPartData(g.parts[0])?.toolName;
        const Node =
          g.kind === "crypto" && firstTool === "fear_greed_index"
            ? FearGreedStep
            : g.kind === "crypto" && firstTool === "crypto_price"
              ? CryptoPriceStep
              : g.kind === "sports" && firstTool?.startsWith("get_cricket")
                ? CricketStep
                : NODE_BY_KIND[g.kind];
        const rendered = Node ? (
          <Node group={g} last={i === lastIdx} active={working} />
        ) : null;
        return (
          <div
            key={g.key}
            className="fade-in slide-in-from-bottom-1 animate-in py-1 duration-200 motion-reduce:animate-none"
            style={{ animationDelay: `${Math.min(i, 6) * 30}ms` }}
          >
            {rendered}
            <FailureNote group={g} last={i === lastIdx} />
          </div>
        );
      })}
      {working && <WorkingStep />}
    </div>
  );
}
