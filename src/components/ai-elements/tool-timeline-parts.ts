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

/** Every tool call and each consecutive reasoning run becomes its own step. */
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
    .filter((g) => !["reasoning", "search", "academic", "code", "retrieve", "mcp"].includes(g.kind))
    .reduce((sum, g) => sum + g.parts.length, 0);
  const connectors = groups
    .filter((g) => g.kind === "mcp")
    .reduce((sum, g) => sum + g.parts.length, 0);

  const bits: string[] = [];
  if (searches > 0) bits.push(`Ran ${searches} search${searches === 1 ? "" : "es"}`);
  if (sources > 0) bits.push(`read ${sources} source${sources === 1 ? "" : "s"}`);
  if (connectors > 0)
    bits.push(`${connectors} connector${connectors === 1 ? "" : "s"}`);
  if (notes > 0) bits.push(`${notes} note${notes === 1 ? "" : "s"}`);

  // A single non-search step gets a descriptive label instead of "1 step".
  if (groups.length === 1 && connectors === 1 && bits.length === 0) {
    return ["1 connector"];
  }
  if (groups.length === 1 && others === 1 && bits.length === 0) {
    const kind = groups[0].kind;
    const label: Partial<Record<TimelineKind, string>> = {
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
  if (others > 0) bits.push(`${others} step${others === 1 ? "" : "s"}`);
  if (bits.length === 0) bits.push(`${groups.length} step${groups.length === 1 ? "" : "s"}`);
  return bits;
}