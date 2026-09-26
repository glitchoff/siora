/**
 * The timeline's data model: how message parts are classified into step kinds,
 * grouped into nodes, and read for their inputs, results, and failures.
 *
 * Pure logic only, no JSX — the node components and the timeline root both
 * import from here, which is what keeps them from importing each other.
 */

export type ToolPartData = {
  toolName: string;
  input: Record<string, unknown>;
  output: unknown;
  state:
    | "input-streaming"
    | "input-available"
    | "output-available"
    | "output-error"
    | "output-denied";
  errorText?: string;
};

export type TimelinePart = { type?: string } & Record<string, unknown>;

export type TimelineKind =
  | "reasoning"
  | "search"
  | "retrieve"
  | "academic"
  | "code"
  | "crypto"
  | "sandbox"
  | "datetime"
  | "weather"
  | "memory"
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
  crypto_price: "crypto",
  crypto_trending: "crypto",
  crypto_market_data: "crypto",
  fear_greed_index: "crypto",
  crypto_ohlc: "crypto",
  sandbox_bash: "sandbox",
  sandbox_create_file: "sandbox",
  sandbox_str_replace: "sandbox",
  sandbox_view: "sandbox",
  sandbox_load_skills: "sandbox",
  datetime: "datetime",
  weather: "weather",
  add_memory: "memory",
  delete_memory: "memory",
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
  parts: [TimelinePart];
  key: string;
};

/** Every tool call and each consecutive reasoning run becomes its own step. */
export function groupTimelineParts(
  parts: readonly TimelinePart[]
): TimelineGroup[] {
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
      typeof (part as { toolName?: unknown }).toolName === "string"
        ? ((part as { toolName: string }).toolName)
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

/** Human-readable summary counts for the collapsed header. */
export function summarize(groups: readonly TimelineGroup[]): string[] {
  const notes = groups
    .filter((g) => g.kind === "reasoning")
    .reduce((sum, g) => sum + g.parts.length, 0);
  const searches = groups
    .filter(
      (g) => g.kind === "search" || g.kind === "academic" || g.kind === "code"
    )
    .reduce((sum, g) => sum + g.parts.length, 0);
  const sources = groups
    .filter((g) => g.kind === "retrieve")
    .reduce((sum, g) => sum + g.parts.length, 0);
  const others = groups
    .filter(
      (g) =>
        !["reasoning", "search", "academic", "code", "retrieve"].includes(g.kind)
    )
    .reduce((sum, g) => sum + g.parts.length, 0);

  const bits: string[] = [];
  if (searches > 0) bits.push(`Ran ${searches} search${searches === 1 ? "" : "es"}`);
  if (sources > 0) bits.push(`read ${sources} source${sources === 1 ? "" : "s"}`);
  if (notes > 0) bits.push(`${notes} note${notes === 1 ? "" : "s"}`);

  // A single non-search step gets a descriptive label instead of "1 step".
  if (groups.length === 1 && others === 1 && bits.length === 0) {
    const kind = groups[0].kind;
    const label: Partial<Record<TimelineKind, string>> = {
      sandbox: "1 code run",
      datetime: "1 time check",
      weather: "1 weather check",
      memory: "1 memory lookup",
    };
    const word = label[kind] ?? "1 tool call";
    return [word];
  }
  if (others > 0) bits.push(`${others} step${others === 1 ? "" : "s"}`);
  if (bits.length === 0)
    bits.push(`${groups.length} step${groups.length === 1 ? "" : "s"}`);
  return bits;
}

// ── Part extraction ───────────────────────────────────────────────────────────

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null;
}

export function extractToolPartData(
  part: unknown
): ToolPartData | null {
  if (!isRecord(part)) return null;
  const type = (part.type as string) ?? "";
  const toolName =
    type === "dynamic-tool"
      ? (part.toolName as string)
      : type.startsWith("tool-")
        ? type.replace(/^tool-/, "")
        : null;
  if (!toolName) return null;
  return {
    toolName,
    input: (part.input ?? part.args ?? {}) as Record<string, unknown>,
    output: part.output,
    state: (part.state ??
      (part.errorText
        ? "output-error"
        : part.output !== undefined
          ? "output-available"
          : part.input
            ? "input-available"
            : "input-streaming")) as ToolPartData["state"],
    errorText: part.errorText as string | undefined,
  };
}
