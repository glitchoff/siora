/**
 * The timeline's data model: how message parts are classified into step kinds,
 * grouped into nodes, and read for their inputs, results, and failures.
 *
 * Pure logic only, no JSX — the node components and the timeline root both
 * import from here, which is what keeps them from importing each other.
 */
import { extractToolPartData } from "./tool-part-utils";

export type TimelinePart = { type?: string } & Record<string, unknown>;

export type TimelineKind =
  | "reasoning"
  | "search"
  | "retrieve"
  | "academic"
  | "code"
  | "code_mode"
  | "entertainment"
  | "sports"
  | "crypto"
  | "sandbox"
  | "datetime"
  | "weather"
  | "memory"
  | "mcp"
  | "other";

const KIND_BY_TOOL: Record<string, TimelineKind> = {
  web_search: "search",
  duckduckgo_search: "search",
  retrieve: "retrieve",
  basic_retrieve: "retrieve",
  academic_search: "academic",
  read_paper_abstract: "academic",
  read_arxiv_paper: "academic",
  grep_search: "code",
  movie_tv_search: "entertainment",
  trending_movies: "entertainment",
  trending_tv: "entertainment",
  search_anime: "entertainment",
  get_seasonal_anime: "entertainment",
  get_top_anime: "entertainment",
  get_anime_details: "entertainment",
  search_manga: "entertainment",
  get_manga_details: "entertainment",
  get_top_manga: "entertainment",
  get_sports_scoreboard: "sports",
  get_sports_news: "sports",
  get_sports_teams: "sports",
  get_sports_game_summary: "sports",
  get_sports_rankings: "sports",
  get_cricket_scores: "sports",
  get_cricket_match_details: "sports",
  get_cricket_match_commentary: "sports",
  crypto_price: "crypto",
  crypto_trending: "crypto",
  crypto_market_data: "crypto",
  fear_greed_index: "crypto",
  crypto_ohlc: "crypto",
  sandbox_bash: "sandbox",
  sandbox_task: "sandbox",
  sandbox_create_file: "sandbox",
  sandbox_str_replace: "sandbox",
  sandbox_view: "sandbox",
  sandbox_load_skills: "sandbox",
  sandbox_search_skill: "sandbox",
  sandbox_load_skill: "sandbox",
  datetime: "datetime",
  weather: "weather",
  add_memory: "memory",
  delete_memory: "memory",
  load_mcp_tool: "mcp",
};

export function kindOfToolName(toolName: string): TimelineKind {
  if (toolName === "code_mode") return "code_mode";
  if (toolName.startsWith("mcp_")) return "mcp";
  return KIND_BY_TOOL[toolName] ?? "other";
}

export function kindOfPart(part: TimelinePart | undefined): TimelineKind {
  if (!part) return "other";
  if (part.type === "reasoning") return "reasoning";
  const data = extractToolPartData(part);
  if (!data) return "other";
  return kindOfToolName(data.toolName);
}

export type TimelineGroup = {
  kind: TimelineKind;
  // One part per group. Every tool call gets its own row.
  parts: [TimelinePart];
  key: string;
};

/** `mcp_neon_run_sql` → `{ slug: "neon", tool: "run_sql" }`. */
export function splitMcpToolName(
  toolName: string,
): { slug: string; tool: string } | null {
  if (!toolName.startsWith("mcp_")) return null;
  const rest = toolName.slice(4);
  const sep = rest.indexOf("_");
  if (sep <= 0) return null;
  return { slug: rest.slice(0, sep), tool: rest.slice(sep + 1) };
}

/**
 * Every tool call and each consecutive reasoning run becomes its own step.
 *
 * This is the original grouping, restored. It was briefly changed to merge
 * consecutive same-kind calls, which chained reasoning → search → reasoning
 * into one group and rendered a two-phase turn as a single collapsed row.
 * Per-call steps are the right unit: each one expands into its own UI.
 */
export function groupTimelineParts(parts: readonly TimelinePart[]): TimelineGroup[] {
  const groups: TimelineGroup[] = [];
  let reasoningRun: TimelinePart[] = [];
  const flushReasoning = () => {
    if (reasoningRun.length > 0) {
      // Merge all reasoning deltas into the first part so no text is dropped.
      const merged = {
        ...reasoningRun[0],
        text: reasoningRun.map((p) => String(p.text ?? "")).join(""),
      };
      groups.push({
        kind: "reasoning",
        parts: [merged],
        key: `reasoning-${groups.length}`,
      });
      reasoningRun = [];
    }
  };
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const kind = kindOfPart(part);
    if (kind === "reasoning") {
      reasoningRun.push(part);
      continue;
    }
    flushReasoning();
    if (kind === "other") continue;
    const toolName =
      typeof (part as any).toolName === "string"
        ? ((part as any).toolName as string)
        : kind;
    groups.push({ kind, parts: [part], key: `${kind}-${i}-${toolName}` });
  }
  flushReasoning();
  return groups;
}

/** A tool part has finished when its output (or a terminal error) has landed. */
export function isPartDone(part: TimelinePart): boolean {
  if (part.type === "reasoning") return true;
  const data = extractToolPartData(part);
  if (!data) return true;
  return (
    data.state === "output-available" ||
    data.state === "output-error" ||
    data.state === "output-denied"
  );
}

/** Why a step ended badly, or undefined when it didn't. */
export function errorOf(part: TimelinePart): string | undefined {
  if (part.type === "reasoning") return undefined;
  const data = extractToolPartData(part);
  if (!data) return undefined;
  if (data.state === "output-error")
    return data.errorText?.trim() || "This step failed.";
  return undefined;
}

/** The first failure in a group, so one node can account for its whole run. */
export function groupError(group: TimelineGroup): string | undefined {
  for (const part of group.parts) {
    const message = errorOf(part);
    if (message) return message;
  }
  return undefined;
}

/** Collapse to one line: first sentence, capped. */
function firstLine(text: string, max = 90): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  return `${line.slice(0, max - 1).trimEnd()}…`;
}

/**
 * A one-line preview of what a step actually did.
 *
 * The count summary ("1 search · 1 note") says *how much* happened; this says
 * *what*. For a search that is the query; for a retrieve it is the source title;
 * for reasoning it is the first line of the thinking; for a program it is the
 * tool names it called. A collapsed step with no preview is a step the reader
 * has to open to understand, which defeats collapsing it.
 */
export function previewOf(group: TimelineGroup): string {
  const first = group.parts[0];
  if (!first) return "";

  if (group.kind === "reasoning") {
    const text = group.parts.map((p) => String((p as { text?: unknown }).text ?? "")).join(" ");
    return firstLine(text);
  }

  const data = extractToolPartData(first);
  if (!data) return "";

  const input = (data.input ?? {}) as Record<string, unknown>;
  const output = data.output as Record<string, unknown> | undefined;

  // A search's query is the most useful thing to show.
  const queries = queriesOf(first);
  if (queries.length > 0) {
    return firstLine(queries.join(", "));
  }

  // A retrieve: the page it read.
  if (group.kind === "retrieve") {
    const title =
      String(output?.title ?? "") ||
      String(input.title ?? "") ||
      String(input.url ?? input.uri ?? "");
    if (title) return firstLine(title);
  }

  // A program: which tools it reached for.
  if (group.kind === "code_mode") {
    const trace = (output?.trace ?? []) as { name?: string }[];
    if (Array.isArray(trace) && trace.length > 0) {
      const names = [...new Set(trace.map((t) => String(t.name ?? "")).filter(Boolean))];
      return firstLine(names.join(", "));
    }
    return "";
  }

  // A connector call: what the tool returned, if it says.
  if (group.kind === "mcp") {
    const toolName = String((first as { toolName?: string }).toolName ?? "");
    const split = splitMcpToolName(toolName);
    return split ? firstLine(split.tool) : "";
  }

  // Fall back to a short field the tool echoed back.
  const fallback =
    String(output?.query ?? "") ||
    String(input.query ?? input.q ?? input.name ?? "");
  return fallback ? firstLine(fallback) : "";
}

export function queriesOf(part: TimelinePart): string[] {
  const data = extractToolPartData(part);
  if (!data) return [];
  const input = data.input as Record<string, unknown> | undefined;
  if (!input) return [];
  const query = input.query ?? input.q ?? input.keyword;
  if (Array.isArray(query)) return query.filter(Boolean).map(String);
  if (typeof query === "string" && query.trim()) return [query.trim()];
  return [];
}

/** Human-readable summary counts for the collapsed header. */
export function summarize(groups: readonly TimelineGroup[]): string[] {
  const notes = groups
    .filter((g) => g.kind === "reasoning")
    .reduce((sum, g) => sum + g.parts.length, 0);
  const searches = groups
    .filter((g) => g.kind === "search" || g.kind === "academic" || g.kind === "code")
    .reduce((sum, g) => sum + g.parts.length, 0);
  const sources = groups
    .filter((g) => g.kind === "retrieve")
    .reduce((sum, g) => sum + g.parts.length, 0);
  const others = groups
    .filter(
      (g) =>
        ![
          "reasoning",
          "search",
          "academic",
          "code",
          "retrieve",
          "mcp",
          // Counted as programs above; without this a single program read
          // "1 program · 1 step".
          "code_mode",
        ].includes(g.kind),
    )
    .reduce((sum, g) => sum + g.parts.length, 0);
  const connectors = groups
    .filter((g) => g.kind === "mcp")
    .reduce((sum, g) => sum + g.parts.length, 0);
  const programs = groups
    .filter((g) => g.kind === "code_mode")
    .reduce((sum, g) => sum + g.parts.length, 0);

		const bits: string[] = [];
		if (searches > 0)
			bits.push(`Ran ${searches} search${searches === 1 ? "" : "es"}`);
		if (sources > 0)
			bits.push(`read ${sources} source${sources === 1 ? "" : "s"}`);
		if (connectors > 0)
			bits.push(`${connectors} connector${connectors === 1 ? "" : "s"}`);
		// A program is the shape of the turn, so it leads the header.
		if (programs > 0)
			bits.unshift(`${programs} program${programs === 1 ? "" : "s"}`);
		if (notes > 0) bits.push(`${notes} note${notes === 1 ? "" : "s"}`);

  // A single non-search step gets a descriptive label instead of "1 step".
  if (groups.length === 1 && connectors === 1 && bits.length === 0) {
    return ["1 connector"];
  }
  if (groups.length === 1 && others === 1 && bits.length === 0) {
    const kind = groups[0].kind;
    const label: Partial<Record<TimelineKind, string>> = {
      code_mode: "1 program",
      entertainment: "1 media lookup",
      sports: "1 score check",
      crypto: "1 market lookup",
      sandbox: "1 code run",
      datetime: "1 time check",
      weather: "1 weather check",
      memory: "1 memory lookup",
    };
    const word = label[kind] ?? "1 tool call";
    return [word];
  }
	// A program counts as a step too, so it never trails a stray "1 step".
	if (others > 0)
		bits.push(
			`${others} step${others === 1 ? "" : "s"}`,
		);
	if (bits.length === 0)
		bits.push(`${groups.length} step${groups.length === 1 ? "" : "s"}`);
	return bits;
}