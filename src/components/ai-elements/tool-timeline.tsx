"use client";

import type { LucideIcon } from "lucide-react";
import {
	BarChart3,
	Brain,
	Circle,
	Clapperboard,
	Clock,
	Cloud,
	CloudDrizzle,
	CloudFog,
	CloudLightning,
	CloudRain,
	CloudSnow,
	CloudSun,
	Code2,
	FileEdit,
	FilePlus,
	FileText,
	GraduationCap,
	Lightbulb,
	Link2,
	ListChecks,
	Loader2,
	Puzzle,
	Search,
	Sun,
	Terminal,
	Trophy,
	Wrench,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useChatStore } from "#/lib/stores/chat";
import { cn } from "#/lib/utils";
import {
	ChainOfThought,
	ChainOfThoughtContent,
	ChainOfThoughtHeader,
	ChainOfThoughtSearchResult,
	ChainOfThoughtSearchResults,
	ChainOfThoughtStep,
} from "./chain-of-thought";
import { ResultRow } from "./search-results";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { CodeBlock as SyntaxCodeBlock } from "./code-block";
import {
	arr,
	extractToolPartData,
	extractUnifiedResults,
	getQueryPills,
} from "./tool-part-utils";
import { AnimeCardGrid, AnimeDetailCard } from "./tool-renderers-entertainment";
import { asTaskStatus, TaskCard } from "./tool-renderers-sandbox";
import {
	groupError,
	groupTimelineParts,
	isPartDone,
	kindOfToolName,
	splitMcpToolName,
	summarize,
	type TimelineGroup,
	type TimelineKind,
	type TimelinePart,
} from "./tool-timeline-parts";

// ── Per-kind icons ────────────────────────────────────────────────────────────

export const KIND_ICON: Record<TimelineKind, LucideIcon> = {
	search: Search,
	retrieve: Link2,
	academic: GraduationCap,
	code: Code2,
	code_mode: Code2,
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
	code_mode: "Running a program",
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

/**
 * The live mark in the transcript: a 3×3 matrix whose cells pulse on a
 * staggered delay.
 *
 * This is the original implementation from `3cd6f73`, restored. A later pass
 * replaced it with a single pulsing dot on the theory that "one dot says it in
 * less" — that was wrong in practice. A lone dot reads as a disabled control;
 * nine cells at different phases read unmistakably as *ongoing* work, and the
 * stagger is what carries that, not the number of cells.
 *
 * `bg-primary` is deliberate: this is the one element in the transcript allowed
 * to hold the accent while a turn is in flight.
 */
export function Live() {
	return (
		<span
			className="grid size-4 shrink-0 grid-cols-3 gap-[3px]"
			role="status"
			aria-label="Working"
		>
			{Array.from({ length: 9 }).map((_, i) => (
				<span
					className="size-[3px] animate-pulse rounded-full bg-primary motion-reduce:animate-none"
					key={i}
					style={{ animationDelay: `${i * 90}ms` }}
				/>
			))}
		</span>
	);
}

// ── Compacted AI step tail ──────────────────────────────────────────────────

/**
 * The tail of a group while the model is still producing.
 *
 * Three small dots, not the 3×3 matrix: this sits directly under the header,
 * which already carries `Live()`, so it must be the quieter of the two marks or
 * the row reads as two loaders stacked. The dots are muted at half opacity and
 * pulse on a 200ms stagger — the original behaviour from `3cd6f73`, kept.
 */
export function WorkingStep() {
	return (
		<ChainOfThoughtStep
			last
			iconNode={
				<span
					aria-label="working"
					className="flex shrink-0 items-center gap-[3px]"
				>
					{[0, 1, 2].map((i) => (
						<span
							className="size-1.5 animate-pulse rounded-full bg-muted-foreground/50 motion-reduce:animate-none"
							key={i}
							style={{ animationDelay: `${i * 200}ms` }}
						/>
					))}
				</span>
			}
			label={<span className="sr-only">Working</span>}
		/>
	);
}

// ── Query pills + result list ────────────────────────────────────────────────

function QueryBadges({ queries }: { queries: string[] }) {
	if (queries.length === 0) return null;
	return (
		<ChainOfThoughtSearchResults>
			{queries.map((q, i) => (
				<ChainOfThoughtSearchResult key={`${q}-${i}`}>
					{q}
				</ChainOfThoughtSearchResult>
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
	return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** `Crypto Price` → `Crypto price` — a heading, not a Title. */
function sentenceCase(name: string) {
	const words = displayToolName(name);
	return words.charAt(0) + words.slice(1).toLowerCase();
}

/** `1` → `1 result`, `4` → `4 results`. */
function plural(n: number, word: string) {
	return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * The concrete result of a step, in one short line: a count, an amount, a
 * status. This is what sits beside the heading while the row is collapsed, so a
 * reader learns *what came back* without opening anything. It is deliberately
 * numbers-and-nouns — the prose lives in the body.
 */
function resultPeek(group: TimelineGroup): string {
	const part = group.parts[0];
	if (!part) return "";
	const data = extractToolPartData(part);
	if (!data) return "";
	const toolName = data.toolName;
	const input = (data.input ?? {}) as Record<string, unknown>;
	const output = (data.output ?? {}) as Record<string, unknown>;
	const done = isPartDone(part);

	if (!done) return "";
	if (data.state === "output-error") return "failed";

	const results = extractUnifiedResults(data);
	const n = results.length;

	switch (toolName) {
		case "web_search":
		case "duckduckgo_search":
		case "academic_search":
		case "grep_search":
			return n > 0 ? plural(n, "result") : "";
		case "retrieve":
		case "basic_retrieve":
			return n > 0 ? plural(n, "page") : "";
		case "sandbox_bash": {
			const exit = output.exitCode as number | undefined;
			if (exit === undefined) return "";
			return exit === 0 ? "exit 0" : `exit ${exit}`;
		}
		case "sandbox_view": {
			const content = String(output.content ?? "");
			if (!content) return "";
			return plural(content.split("\n").length, "line");
		}
		case "sandbox_create_file":
		case "sandbox_str_replace": {
			const path = String(input.path ?? "");
			return path.split(/[/\\]/).filter(Boolean).pop() ?? "";
		}
		case "sandbox_load_skills": {
			const skills = output.skills;
			const count =
				skills && typeof skills === "object" && !Array.isArray(skills)
					? Object.keys(skills).length
					: Array.isArray(input.names)
						? input.names.length
						: 0;
			return count > 0 ? plural(count, "skill") : "";
		}
		case "crypto_price": {
			const coins = arr<any>(output.results);
			const first = coins[0];
			if (!first) return "";
			const price =
				typeof first.current_price === "number"
					? `$${first.current_price.toLocaleString(undefined, { maximumFractionDigits: first.current_price >= 1 ? 2 : 6 })}`
					: "";
			const more = coins.length > 1 ? ` +${coins.length - 1}` : "";
			return `${price}${more}`.trim();
		}
		case "fear_greed_index": {
			const current = output.current as Record<string, unknown> | null;
			return current?.value != null ? `${current.value}/100` : "";
		}
		case "weather": {
			const cw = (output.current_weather ?? output) as Record<string, unknown>;
			return cw.temperature != null
				? `${Math.round(cw.temperature as number)}°C`
				: "";
		}
		case "datetime":
			return n > 0 ? results[0].title : "";
		case "get_cricket_scores": {
			const count =
				arr<any>(output.liveMatches).length +
				arr<any>(output.recentMatches).length +
				arr<any>(output.upcomingMatches).length;
			return count > 0 ? plural(count, "match").replace("matchs", "matches") : "";
		}
		case "get_cricket_match_commentary":
			return plural(arr<any>(output.commentary).length, "ball");
		case "code_mode": {
			const calls = output.toolCalls;
			const trace = arr<any>(output.trace);
			const count = typeof calls === "number" ? calls : trace.length;
			return count > 0 ? plural(count, "call") : "";
		}
	}

	// Everything else: the first thing the tool actually returned, if it has a
	// count or a title to give.
	if (n > 0) return plural(n, "result");
	const count = arr<any>(output.results ?? output.items).length;
	if (count > 0) return plural(count, "result");
	return "";
}

/**
 * The row heading for a step: **what it did**, in two or three words.
 *
 * A row is a heading, not a record. The arguments and the result are the
 * details, and details live behind the disclosure — so the label names the
 * action ("Searching the web", "Crypto prices") and never pastes in a query, a
 * command or a page title. Those are what the expanded body is for.
 */
function shortHeading(group: TimelineGroup): string {
	const part = group.parts[0];
	if (!part) return "";
	const data = extractToolPartData(part);
	const toolName = data?.toolName ?? "";
	const done = isPartDone(part);

	switch (toolName) {
		case "web_search":
		case "duckduckgo_search":
			return done ? "Web search" : "Searching the web";
		case "retrieve":
		case "basic_retrieve":
			return done ? "Read a page" : "Reading a page";
		case "academic_search":
			return done ? "Paper search" : "Searching papers";
		case "read_paper_abstract":
			return done ? "Paper abstract" : "Reading an abstract";
		case "read_arxiv_paper":
			return done ? "Read a paper" : "Reading a paper";
		case "grep_search":
			return done ? "Code search" : "Searching code";
		case "datetime":
			return done ? "Date & time" : "Checking the time";
		case "weather":
			return done ? "Weather" : "Checking the weather";
		case "add_memory":
			return done ? "Remembered" : "Remembering";
		case "delete_memory":
			return done ? "Forgot" : "Forgetting";
		case "load_mcp_tool":
			return done ? "Connector loaded" : "Loading connector";
		case "code_mode":
			return done ? "Ran a program" : "Running a program";
	}

	if (toolName.startsWith("mcp_")) {
		const split = splitMcpToolName(toolName);
		if (!split) return done ? "Connector call" : "Calling a connector";
		const tool = displayToolName(split.tool);
		return done ? tool : `${tool}…`;
	}

	if (toolName.startsWith("sandbox_") || toolName === "sandbox_task") {
		return done ? (LABEL_NICE[toolName] ?? "Sandbox") : "Running code";
	}

	switch (toolName) {
		case "get_cricket_scores":
			return done ? "Cricket scores" : "Checking scores";
		case "get_cricket_match_details":
			return done ? "Match details" : "Reading a match";
		case "get_cricket_match_commentary":
			return done ? "Match commentary" : "Reading commentary";
		case "crypto_price":
			return done ? "Crypto prices" : "Fetching prices";
		case "fear_greed_index":
			return done ? "Fear & greed" : "Fetching the index";
		case "crypto_trending":
			return done ? "Trending coins" : "Fetching trending coins";
		case "crypto_market_data":
			return done ? "Crypto market" : "Fetching market data";
		case "crypto_ohlc":
			return done ? "Price history" : "Fetching price history";
		case "movie_tv_search":
			return done ? "Title search" : "Looking up a title";
		case "trending_movies":
			return done ? "Trending movies" : "Fetching trending movies";
		case "trending_tv":
			return done ? "Trending shows" : "Fetching trending shows";
		case "search_anime":
			return done ? "Anime search" : "Searching anime";
		case "search_manga":
			return done ? "Manga search" : "Searching manga";
		case "get_anime_details":
			return done ? "Anime details" : "Reading anime details";
		case "get_manga_details":
			return done ? "Manga details" : "Reading manga details";
		case "get_seasonal_anime":
			return done ? "Seasonal anime" : "Fetching seasonal anime";
		case "get_top_anime":
			return done ? "Top anime" : "Fetching top anime";
		case "get_top_manga":
			return done ? "Top manga" : "Fetching top manga";
		case "get_sports_scoreboard":
			return done ? "Scoreboard" : "Checking the scoreboard";
		case "get_sports_news":
			return done ? "Sports news" : "Reading sports news";
		case "get_sports_teams":
			return done ? "Teams" : "Looking up teams";
		case "get_sports_game_summary":
			return done ? "Game summary" : "Reading a game summary";
		case "get_sports_rankings":
			return done ? "Rankings" : "Checking rankings";
	}

	// Unknown tool: its name is the only honest heading there is.
	const name = toolName || "Tool";
	return done ? sentenceCase(name) : displayToolName(name);
}

// ── Sandbox inline renderer (miniscira's run-code/bash look) ─────────────────

function CodeBlock({
	text,
	destructive,
}: {
	text: string;
	destructive?: boolean;
}) {
	if (!text.trim()) return null;
	return (
		<pre
			className={cn(
				"max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border p-2.5 font-mono text-xs leading-relaxed",
				destructive
					? "border-destructive/30 bg-destructive/5 text-destructive"
					: "border-border bg-muted/60 text-foreground",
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
				<span className="shrink-0 select-none text-muted-foreground">
					writing
				</span>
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
	const threadId = useChatStore((s) => s.currentId);
	const data = extractToolPartData(part);
	if (!data) return null;
	const input = data.input as Record<string, unknown>;
	const output = data.output as Record<string, unknown> | undefined;
	const loading = !isPartDone(part);

	// A background task renders as a task card: status, elapsed, log, cancel.
	// `sandbox_bash` with background:true returns a taskId, and a persisted
	// task result arrives as a sandbox_task part — both are the same card.
	const taskId =
		data.toolName === "sandbox_task"
			? String(output?.taskId ?? input?.taskId ?? "")
			: data.toolName === "sandbox_bash" && output?.taskId
				? String(output.taskId)
				: "";
	if (taskId) {
		const command =
			data.toolName === "sandbox_bash"
				? String(input?.command ?? "")
				: undefined;
		return (
			<TaskCard
				taskId={taskId}
				label={String(output?.label ?? command?.split("\n")[0] ?? "Task")}
				command={command}
				status={asTaskStatus(output?.status)}
				startedAt={output?.startedAt as number | undefined}
				elapsedSec={output?.elapsedSec as number | undefined}
				tail={output?.tail as string | undefined}
				threadId={threadId}
			/>
		);
	}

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
					<div className="text-muted-foreground text-xs">
						exit code {exitCode}
					</div>
				)}
			</div>
		);
	}

	const isView = data.toolName === "sandbox_view";
	const content: string = String(output?.content ?? "");
	const message: string = String(
		(output as Record<string, unknown>)?.message ?? "",
	);

	if (data.toolName === "sandbox_create_file" && loading) {
		const streaming = String(input?.content ?? "");
		if (streaming) {
			return (
				<StreamingWriteBox text={streaming} path={String(input?.path ?? "")} />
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
	sandbox_task: "Background task",
	sandbox_create_file: "Write file",
	sandbox_str_replace: "Edit file",
	sandbox_view: "View file",
	sandbox_load_skills: "Load skills",
};

function SandboxStep({ group, last, active }: StepProps) {
	const [userOpen, setUserOpen] = useState(false);
	const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
	const part = group.parts[0];
	return (
		<ChainOfThoughtStep
			last={last}
			icon={SANDBOX_ICON[extractToolPartData(part)?.toolName ?? ""] ?? Terminal}
			iconNode={live ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			peek={resultPeek(group)}
			open={userOpen}
			onOpenChange={setUserOpen}
			collapsible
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
	if (!data)
		return {
			results: [],
			rawItems: [],
			rawDetail: null,
			datetime: "",
			error: "",
		};
	const o = data.output && typeof data.output === "object" ? data.output : null;
	const error =
		o && typeof (o as any).error === "string" ? (o as any).error : "";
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
		(data.toolName === "get_anime_details" ||
			data.toolName === "get_manga_details") &&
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
	return {
		results: extractUnifiedResults(data),
		rawItems,
		rawDetail,
		datetime,
		error,
	};
}

function ResultStep({ group, last, active }: StepProps) {
	const [userOpen, setUserOpen] = useState(false);
	const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
	const open = userOpen;
	const data = extractToolPartData(group.parts[0])!;
	// Pills that merely repeat the step label add noise — drop them.
	const queries = getQueryPills(data).filter(
		(q) => q.toLowerCase() !== displayToolName(data.toolName).toLowerCase(),
	);
	const isRetrieve =
		data.toolName === "retrieve" || data.toolName === "basic_retrieve";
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
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={open}
			onOpenChange={setUserOpen}
			collapsible
		>
			<QueryBadges queries={queries} />
			{isRetrieve ? (
				<>
					{!data.output && (
						<p className="text-muted-foreground text-xs">Fetching page…</p>
					)}
					{pageText && <CodeBlock text={pageText} />}
					{retrieveErrors.map((e, i) => (
						<p
							key={i}
							className="flex items-start gap-1.5 text-destructive/90 text-xs"
						>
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
	const [userOpen, setUserOpen] = useState(false);
	const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
	const open = userOpen;
	const data = extractToolPartData(group.parts[0])!;
	// Pills that merely repeat the step label add noise — drop them.
	const queries = getQueryPills(data).filter(
		(q) => q.toLowerCase() !== displayToolName(data.toolName).toLowerCase(),
	);
	const listData = listResultsFor(group.parts[0]);
	const Icon = KIND_ICON[group.kind] ?? Search;
	return (
		<ChainOfThoughtStep
			last={last}
			icon={Icon}
			iconNode={live ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={open}
			onOpenChange={setUserOpen}
			collapsible
		>
			<QueryBadges queries={queries} />
			{listData.rawDetail ? (
				<AnimeDetailCard a={listData.rawDetail as any} />
			) : listData.rawItems.length > 0 ? (
				<AnimeCardGrid
					items={listData.rawItems as any}
					disableScroll={active}
				/>
			) : listData.error ? (
				<p className="text-destructive/90 text-xs">{listData.error}</p>
			) : null}
		</ChainOfThoughtStep>
	);
}

// ── Cricket card ──────────────────────────────────────────────────────────────

function CricketStep({ group, last, active }: StepProps) {
	const [userOpen, setUserOpen] = useState(false);
	const data = extractToolPartData(group.parts[0])!;
	const o = (data.output ?? {}) as Record<string, any>;
	const loading = !isPartDone(group.parts[0]);
	const toolName = data.toolName;
	const rows = listResultsFor(group.parts[0]).results;

	// The counts and the match name are details — they belong under the row,
	// not in the heading.
	let detail = "";
	if (toolName === "get_cricket_scores") {
		const live = arr<any>(o.liveMatches).length;
		const recent = arr<any>(o.recentMatches).length;
		const up = arr<any>(o.upcomingMatches).length;
		detail = [
			live && `${live} live`,
			recent && `${recent} recent`,
			up && `${up} upcoming`,
		]
			.filter(Boolean)
			.join(" · ");
	} else if (toolName === "get_cricket_match_details") {
		const md = o.matchDetails;
		detail = [md?.matchDesc, md?.status].filter(Boolean).join(" · ");
	}

	return (
		<ChainOfThoughtStep
			last={last}
			icon={Trophy}
			iconNode={active && !loading ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={userOpen}
			onOpenChange={setUserOpen}
			collapsible
		>
			{detail && (
				<div className="text-muted-foreground text-xs">{detail}</div>
			)}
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
			{rows.length > 0 ? (
				<ResultList results={rows} scroll={rows.length > 5} />
			) : null}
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

function WeatherStep({ group, last, active }: StepProps) {
	const [userOpen, setUserOpen] = useState(false);
	const data = extractToolPartData(group.parts[0])!;
	const o = (data.output ?? {}) as Record<string, any>;
	const loading = !isPartDone(group.parts[0]);
	// New tool returns a flat object; older persisted messages carry the raw
	// Open-Meteo payload nested under current_weather.
	const cw = (o.current_weather ?? o) as Record<string, any>;
	const cond = WMO[cw.weathercode as number] ?? {
		label: "Unknown",
		icon: CloudSun,
	};
	const CondIcon = cond.icon;
	const input = data.input as Record<string, any>;
	const location =
		typeof o.location === "string" && o.location
			? o.location
			: typeof input?.location === "string" && input.location
				? input.location
				: typeof o.latitude === "number" && typeof o.longitude === "number"
					? `${o.latitude.toFixed(2)}, ${o.longitude.toFixed(2)}`
					: typeof input?.latitude === "number" &&
							typeof input?.longitude === "number"
						? `${input.latitude.toFixed(2)}, ${input.longitude.toFixed(2)}`
						: "";
	return (
		<ChainOfThoughtStep
			last={last}
			icon={CloudSun}
			iconNode={active && !loading ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={userOpen}
			onOpenChange={setUserOpen}
			collapsible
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
							{cw.temperature != null
								? `${Math.round(cw.temperature as number)}°C`
								: "--"}
						</div>
						<div className="mt-1 text-xs text-muted-foreground">
							{[cond.label, location].filter(Boolean).join(" · ")}
						</div>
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

function dirLabel(deg: number): string {
	const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
	return dirs[Math.round(deg / 45) % 8];
}

// ── Crypto price card ────────────────────────────────────────────────────────

function fmtPrice(n: number): string {
	if (n >= 1000)
		return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
	if (n >= 1) return `$${n.toFixed(2)}`;
	return `$${n.toPrecision(3)}`;
}

function CryptoPriceStep({ group, last, active }: StepProps) {
	const [userOpen, setUserOpen] = useState(false);
	const data = extractToolPartData(group.parts[0])!;
	const o = (data.output ?? {}) as Record<string, any>;
	const loading = !isPartDone(group.parts[0]);
	const coins = Array.isArray(o.results) ? o.results : [];
	return (
		<ChainOfThoughtStep
			last={last}
			icon={BarChart3}
			iconNode={active && !loading ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={userOpen}
			onOpenChange={setUserOpen}
			collapsible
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
									<img
										src={c.image}
										alt=""
										className="size-6 shrink-0 rounded-full"
									/>
								) : (
									<span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted/50 font-mono text-[10px]">
										{(c.symbol ?? "?").slice(0, 2)}
									</span>
								)}
								<div className="min-w-0 flex-1 leading-tight">
									<div className="text-sm font-medium text-foreground truncate">
										{c.name}{" "}
										<span className="text-muted-foreground/60">{c.symbol}</span>
									</div>
									{c.market_cap != null && c.market_cap > 0 && (
										<div className="text-[11px] text-muted-foreground/70 tabular-nums">
											MCap ${(c.market_cap / 1e9).toFixed(1)}B
										</div>
									)}
								</div>
								<div className="shrink-0 text-right leading-tight">
									<div className="font-mono text-sm font-semibold tabular-nums text-foreground">
										{typeof c.current_price === "number"
											? fmtPrice(c.current_price)
											: "--"}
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

function fearGreedMeta(value: number): {
	label: string;
	color: string;
	pct: number;
} {
	if (value < 25)
		return { label: "Extreme Fear", color: "text-destructive", pct: value };
	if (value < 45) return { label: "Fear", color: "text-warning", pct: value };
	if (value < 55)
		return { label: "Neutral", color: "text-warning", pct: value };
	if (value < 75) return { label: "Greed", color: "text-success", pct: value };
	return { label: "Extreme Greed", color: "text-success", pct: value };
}

function FearGreedStep({ group, last, active }: StepProps) {
	const [userOpen, setUserOpen] = useState(false);
	const data = extractToolPartData(group.parts[0])!;
	const o = (data.output ?? {}) as Record<string, unknown>;
	const loading = !isPartDone(group.parts[0]);
	const current = o.current as Record<string, unknown> | null;
	const value =
		typeof current?.value === "number" ? current.value : Number(current?.value);
	const meta = !isNaN(value) ? fearGreedMeta(value) : null;
	return (
		<ChainOfThoughtStep
			last={last}
			icon={BarChart3}
			iconNode={active && !loading ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={userOpen}
			onOpenChange={setUserOpen}
			collapsible
		>
			{loading ? (
				<div className="rounded-xl border border-border/50 bg-card px-4 py-3 text-muted-foreground text-xs shadow-sm">
					Fetching…
				</div>
			) : meta && current ? (
				<div className="rounded-xl border border-border/50 bg-card px-4 py-3 shadow-sm">
					<div className="flex items-baseline gap-2">
						<span
							className={`font-mono text-2xl font-semibold tabular-nums leading-none ${meta.color}`}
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

function DatetimeStep({ group, last, active }: StepProps) {
	const [userOpen, setUserOpen] = useState(false);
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
			iconNode={active && !isPartDone(part) ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={userOpen}
			onOpenChange={setUserOpen}
			collapsible
		>
			<div className="rounded-xl border border-border/50 bg-card px-4 py-3 shadow-sm">
				{dateLine ? (
					<div className="flex flex-col gap-0.5 leading-snug">
						<span className="text-sm font-medium text-foreground">
							{dateLine}
						</span>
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
	const [userOpen, setUserOpen] = useState(false);
	const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
	const data = extractToolPartData(group.parts[0])!;
	const input = (data.input ?? {}) as Record<string, unknown>;
	const loading = !isPartDone(group.parts[0]);
	const isAdd = data.toolName === "add_memory";
	// The memory itself lives on the *input* (`content` / `topic`). The output
	// note is a fixed string ("Memory will be saved.") and says nothing useful.
	const subject = String((isAdd ? input.content : input.topic) ?? "").trim();
	const failed = data.state === "output-error";

	return (
		<ChainOfThoughtStep
			last={last}
			icon={Brain}
			iconNode={live ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={userOpen}
			onOpenChange={setUserOpen}
			collapsible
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
				<div className="space-y-1 text-xs text-muted-foreground">
					{subject && (
						<div className="whitespace-pre-wrap text-foreground/80">
							{subject}
						</div>
					)}
					<div>
						{isAdd ? "Saved to your profile." : "Removed from your profile."}
					</div>
				</div>
			)}
		</ChainOfThoughtStep>
	);
}

function McpStep({ group, last, active }: StepProps) {
	const [userOpen, setUserOpen] = useState(false);
	const live = Boolean(active) && group.parts.some((p) => !isPartDone(p));
	return (
		<ChainOfThoughtStep
			last={last}
			icon={Puzzle}
			iconNode={live ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={userOpen}
			onOpenChange={setUserOpen}
			collapsible
		>
			<McpStepContent part={group.parts[0]} />
		</ChainOfThoughtStep>
	);
}

function McpStepContent({ part }: { part: TimelinePart }) {
	const data = extractToolPartData(part);
	if (!data) return null;
	const loading = !isPartDone(part);
	const input = data.input as Record<string, unknown> | undefined;
	const output = data.output as Record<string, unknown> | undefined;
	// Prefer the connector's display name from the tool output; the input only
	// carries the raw server id.
	const name =
		String(output?.name ?? "") || String(input?.id ?? input?.serverId ?? "");
	if (loading) {
		return <div className="text-muted-foreground text-xs">Connecting…</div>;
	}
	const tools = String(
		(data.output as Record<string, unknown> | undefined)?.available_tools ?? "",
	)
		.split("\n")
		.map((line) => line.replace(/^-\s*/, "").trim())
		.filter(Boolean);
	return (
		<div className="space-y-1.5">
			{name && (
				<div className="font-mono text-muted-foreground text-xs">{name}</div>
			)}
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
				<div className="text-xs text-muted-foreground">
					No tools exposed by this connector.
				</div>
			)}
		</div>
	);
}

/**
 * The opening of a note, as the row's label.
 *
 * The label *is* the first line of the thought — truncated, never replaced by a
 * word like "Notes". A generic word says nothing about what was thought; the
 * model's own opening sentence does. The full note stays behind the disclosure.
 */
function noteLine(text: string): string {
	const flat = text.replace(/\s+/g, " ").trim();
	if (!flat) return "";
	return flat.length > 120 ? `${flat.slice(0, 119).trimEnd()}…` : flat;
}

function ReasoningStep({ group, last }: StepProps) {
	const [userOpen, setUserOpen] = useState(false);
	const open = userOpen;
	const text = String(group.parts[0].text ?? "").trim();
	return (
		<ChainOfThoughtStep
			last={last}
			icon={Lightbulb}
			// No live mark here. The group header already shows one, and a
			// reasoning row is a *record* of a thought that has already been
			// produced — it is never the thing currently waiting. It used to
			// render `<Live />` while `active`, which is why one turn could show
			// three separate loaders (header, this row, and the tail).
			label={
				<span className="truncate">
					{text ? noteLine(text) : "Thinking"}
				</span>
			}
			labelMuted
			open={open}
			onOpenChange={setUserOpen}
			collapsible={Boolean(text)}
		>
			{text && (
				// A note in the margin, not body copy: no italic (the model's words
				// are not emphasis), muted, and short. A reasoning trace can run for
				// pages; the row is a glimpse of it, so the body is capped to a few
				// lines and scrolls rather than pushing the answer off screen.
				<div className="max-h-24 w-full overflow-y-auto whitespace-pre-wrap text-muted-foreground text-xs leading-5 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border">
					{text}
				</div>
			)}
		</ChainOfThoughtStep>
	);
}

/**
 * `code_mode` — the program the model wrote, with the calls it made inside it.
 *
 * **Parent, not a list.** A program is one step that *owns* its tool calls, so
 * the calls nest under it rather than sitting beside it as siblings. A turn that
 * ran three programs is three steps, each expandable to the calls it made — not
 * one flat list of a dozen calls with no indication of which program made them.
 *
 * Each call is itself expandable, because "what did this call return?" is the
 * question a trace exists to answer and a name plus a duration does not.
 *
 * Before this existed the step rendered as **nothing**: `code_mode` had no entry
 * in `NODE_BY_KIND`, and `ToolTimelineSteps` silently drops a group whose node is
 * undefined — so three programs showed three invisible steps while the header
 * counted them.
 */
/**
 * Does a call made *inside* a program have a card worth showing?
 *
 * A program's trace is a list of tool names. Most are plumbing — `run_sql`,
 * `list_projects`, a connector handshake — and showing them adds nothing the
 * dialog does not already say. A few produce something to look at: a price
 * chart, a catalogue carousel.
 *
 * **No renderer, no entry.** Connector calls are excluded outright: their card
 * says "Connector loaded / No tools exposed", which is a status, not a result.
 * Fourteen of those under one program is noise, not information.
 */
function cardForToolName(
	toolName: string,
): ((p: StepProps) => JSX.Element) | undefined {
	// Connectors are plumbing inside a program — the tools they expose are the
	// interesting part, and those are what the program actually called.
	if (toolName.startsWith("mcp_") || toolName === "load_mcp_tool") return undefined;

	if (toolName === "crypto_price") return CryptoPriceStep;
	if (toolName === "fear_greed_index") return FearGreedStep;
	if (toolName.startsWith("get_cricket")) return CricketStep;
	if (toolName.startsWith("sandbox_")) return SandboxStep;

	// Everything else needs a *content* card. `ResultStep`, `DatetimeStep`,
	// `MemoryStep`, `ReasoningStep` are row-shaped and add nothing here.
	const kind = kindOfToolName(toolName);
	if (kind === "entertainment" || kind === "weather") {
		return NODE_BY_KIND[kind];
	}
	return undefined;
}

function CodeModeStep({ group, last, active }: StepProps) {
	const data = extractToolPartData(group.parts[0]);
	const [dialogOpen, setDialogOpen] = useState(false);
	const output = (data?.output ?? {}) as {
		ok?: boolean;
		result?: unknown;
		toolCalls?: number;
		durationMs?: number;
		trace?: {
			name: string;
			args?: string;
			ok: boolean;
			durationMs: number;
			error?: string;
			result?: string;
		}[];
	};
	const trace = Array.isArray(output.trace) ? output.trace : [];
	const n = typeof output.toolCalls === "number" ? output.toolCalls : trace.length;
	const done = isPartDone(group.parts[0]);
	const failed = data?.state === "output-error" || output.ok === false;
	const code = String((data?.input as { code?: unknown })?.code ?? "");

	// Only the calls that produced something to look at.
	const cardCalls = trace.filter((c) => Boolean(cardForToolName(c.name)));

	return (
		<>
			{/* One row per program. The calls it made that produced something to look
			    at hang under this row — not under a second "N results" disclosure,
			    which only added a level and said nothing. */}
			<ChainOfThoughtStep
				last={last}
				icon={Code2}
				iconNode={active && !done ? <Live /> : undefined}
				label={
					<button
						type="button"
						onClick={() => setDialogOpen(true)}
						className="flex w-full min-w-0 items-center gap-2 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						<span className="truncate">{shortHeading(group)}</span>
						<span className="shrink-0 text-muted-foreground text-xs tabular-nums">
							{n} tool call{n === 1 ? "" : "s"}
						</span>
					</button>
				}
				collapsible={cardCalls.length > 0}
			>
				<div className="flex flex-col gap-2">
					{cardCalls.map((call, i) => (
						<TraceCard key={`${call.name}-${i}`} call={call} />
					))}
				</div>
			</ChainOfThoughtStep>

			<Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
				<DialogContent className="flex max-h-[85vh] flex-col gap-4 sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle className="flex items-center gap-2 text-base">
							<Code2 className="size-4 text-muted-foreground" />
							{done ? "Program" : "Running program"}
						</DialogTitle>
						<DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
							<span>
								{n} tool call{n === 1 ? "" : "s"}
							</span>
							{typeof output.durationMs === "number" && (
								<span className="tabular-nums">
									{Math.round(output.durationMs)}ms
								</span>
							)}
							{failed && <span className="text-destructive">Failed</span>}
						</DialogDescription>
					</DialogHeader>

					<div className="min-h-0 flex-1 overflow-auto">
						{code ? (
							<SyntaxCodeBlock code={code} language="javascript" />
						) : (
							<p className="text-muted-foreground text-sm">
								Program source was not returned for this step
							</p>
						)}
					</div>

					{/* Output only. The calls live under the step, not here — this
					    dialog answers "what did the program do?" */}
					<div className="flex max-h-56 min-h-0 flex-col gap-2 overflow-auto border-t pt-3">
						<h4 className="text-muted-foreground text-xs">Output</h4>
						{failed && data?.errorText ? (
							<pre className="whitespace-pre-wrap rounded-md border border-destructive/30 bg-destructive/10 p-2 font-mono text-[11px] text-destructive">
								{String(data.errorText)}
							</pre>
						) : (
							<pre className="whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-2 font-mono text-[11px]">
								{output.result === undefined
									? "(no output yet)"
									: typeof output.result === "string"
										? output.result
										: JSON.stringify(output.result, null, 2)}
							</pre>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}

/**
 * A call inside a program that produced something to look at — a price chart, a
 * catalogue carousel — rendered as its real card, not as a row with a name.
 *
 * The card keeps its own row header. An earlier version tried to hide it with a
 * descendant selector against `ChainOfThoughtStep`'s DOM and hid the card body
 * along with it, which is exactly the class of bug that makes a transcript lie
 * about what happened. The header is one short line and it names the tool.
 */
function TraceCard({
	call,
}: {
	call: { name: string; ok: boolean; durationMs: number; error?: string; result?: string };
}) {
	const Card = cardForToolName(call.name);
	if (!Card) return null;

	// The cards take a `TimelineGroup`. The trace keeps the result as JSON text,
	// so rebuild the part it expects.
	const part = {
		type: `tool-${call.name}`,
		state: call.ok ? "output-available" : "output-error",
		input: {},
		output: parseTraceResult(call.result),
		errorText: call.error,
	} as TimelinePart;

	return (
		<Card
			group={{ kind: kindOfToolName(call.name), parts: [part], key: call.name }}
			last
			active={false}
		/>
	);
}

/** Trace results are serialised; the cards want the original value. */
function parseTraceResult(text: string | undefined): unknown {
	if (!text) return undefined;
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

/** One call inside a program: name, error if any, duration. */
/**
 * A connector tool call — `mcp_<slug>_<tool>`.
 *
 * Distinct from `load_mcp_tool` (the connector handshake, handled by `McpStep`).
 * These are the actual calls made against a connected server, and they had no
 * renderer at all, so every one of them was invisible.
 */
function McpToolStep({ group, last, active }: StepProps) {
	const data = extractToolPartData(group.parts[0]);
	const [userOpen, setUserOpen] = useState(false);
	const toolName = data?.toolName ?? "";
	const split = splitMcpToolName(toolName);
	const slug = split?.slug ?? "connector";
	const done = isPartDone(group.parts[0]);
	const failed = data?.state === "output-error";

	return (
		<ChainOfThoughtStep
			last={last}
			icon={Puzzle}
			iconNode={active && !done ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={userOpen}
			onOpenChange={setUserOpen}
			collapsible
		>
			<div className="text-muted-foreground text-xs capitalize">{slug}</div>
			{data?.input !== undefined && (
				<pre className="max-h-48 overflow-auto rounded-lg border border-border bg-muted/60 p-2 font-mono text-[11px]">
					{JSON.stringify(data.input, null, 2)}
				</pre>
			)}
			{data?.output !== undefined && (
				<pre className="max-h-64 overflow-auto rounded-lg border border-border bg-muted/40 p-2 font-mono text-[11px]">
					{typeof data.output === "string"
						? data.output
						: JSON.stringify(data.output, null, 2)}
				</pre>
			)}
			{failed && <p className="text-destructive text-xs">{String(data?.errorText ?? "")}</p>}
		</ChainOfThoughtStep>
	);
}

/**
 * Fallback for a tool with no dedicated renderer.
 *
 * The point is that **nothing renders as nothing**. A step the header counted
 * but the list skipped reads as a bug; a plain card with the name, arguments and
 * output is always better than silence.
 */
function GenericStep({ group, last, active }: StepProps) {
	const data = extractToolPartData(group.parts[0]);
	const [userOpen, setUserOpen] = useState(false);
	const done = isPartDone(group.parts[0]);
	const failed = data?.state === "output-error";

	return (
		<ChainOfThoughtStep
			last={last}
			icon={Wrench}
			iconNode={active && !done ? <Live /> : undefined}
			label={<span className="truncate">{shortHeading(group)}</span>}
			open={userOpen}
			onOpenChange={setUserOpen}
			collapsible
		>
			{data?.input !== undefined && (
				<pre className="max-h-48 overflow-auto rounded-lg border border-border bg-muted/60 p-2 font-mono text-[11px]">
					{JSON.stringify(data.input, null, 2)}
				</pre>
			)}
			{data?.output !== undefined && (
				<pre className="max-h-64 overflow-auto rounded-lg border border-border bg-muted/40 p-2 font-mono text-[11px]">
					{typeof data.output === "string"
						? data.output
						: JSON.stringify(data.output, null, 2)}
				</pre>
			)}
			{failed && <p className="text-destructive text-xs">{String(data?.errorText ?? "")}</p>}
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
	code_mode: CodeModeStep,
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
		[parts],
	);
	const isLoadingAny = groups.some((g) => g.parts.some((p) => !isPartDone(p)));
	const working = isStreaming || isLoadingAny;
	// Collapsed by default, always — including while the turn is streaming.
	// This used to auto-open the moment work began, which meant a live turn
	// unrolled every step at full size and pushed the answer off screen. The
	// rows carry their own headings and the header carries a peek; the details
	// are one click away and stay the user's call.
	const [open, setOpen] = useState(false);

	if (groups.length === 0) {
		if (!isStreaming) return null;
		return (
			<div className="not-prose mb-3 w-full py-1">
				<WorkingStep />
			</div>
		);
	}

	const doneCount = groups.filter((g) => g.parts.every(isPartDone)).length;
	const currentGroup = [...groups]
		.reverse()
		.find((g) => g.parts.some((p) => !isPartDone(p)));
	const dominantKind = pickDominantKind(groups);
	const HeaderIcon = KIND_ICON[dominantKind] ?? ListChecks;
	const headerIcon = working ? (
		<Live />
	) : (
		<HeaderIcon className="size-4 shrink-0 text-muted-foreground" />
	);
	// A peek, not a summary: while work runs it says what is running right now;
	// once done it says the one thing the turn found, so the collapsed header
	// answers "what happened" without opening anything.
	const summary = summarize(groups).join(" · ");
	const peek = working
		? `${ACTION_BY_KIND[currentGroup?.kind ?? "other"]}… ${doneCount}/${groups.length}`
		: summary;

	return (
		// Flat row, hairline, no card. The header says what ran in words; the
		// pills say it again in counts, so the pills only appear while work is
		// in flight — when "which kinds are running" is genuinely new.
		<ChainOfThought
			open={open}
			onOpenChange={setOpen}
			className="not-prose mb-4 w-full space-y-0"
		>
			<ChainOfThoughtHeader
				className="items-center gap-2 pb-2 font-normal text-muted-foreground text-sm [&>svg:last-child]:size-3.5"
				icon={headerIcon}
			>
				<span className="flex min-w-0 items-center gap-2">
					<span className="truncate">{peek}</span>
					{working && <KindPills groups={groups} />}
				</span>
			</ChainOfThoughtHeader>

			{/* The rule under the header. Hairline, not a border box. */}
			<div className="mb-3 h-px w-full bg-border/60" />

			<ChainOfThoughtContent className="space-y-3">
				<ToolTimelineSteps groups={groups} working={working} />
			</ChainOfThoughtContent>
		</ChainOfThought>
	);
}

/** Per-kind counts, highest first. Quiet text in a hairline box, not a pill. */
function KindPills({ groups }: { groups: TimelineGroup[] }) {
	const counts = new Map<TimelineKind, number>();
	for (const g of groups) counts.set(g.kind, (counts.get(g.kind) ?? 0) + 1);
	const tally = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
	if (tally.length === 0) return null;

	return (
		<span className="flex shrink-0 items-center gap-1">
			{tally.map(([kind, count]) => {
				const Icon = KIND_ICON[kind] ?? ListChecks;
				return (
					<span
						key={kind}
						className="inline-flex items-center gap-1 rounded-md border border-border/60 px-1.5 py-0.5 text-[11px] text-muted-foreground tabular-nums"
					>
						<Icon className="size-3 shrink-0" />
						{count}
					</span>
				);
			})}
		</span>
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
								: // A real connector call (`mcp_<slug>_<tool>`) is not the
									// handshake that `McpStep` renders — it needs its own card.
									g.kind === "mcp" && firstTool?.startsWith("mcp_")
									? McpToolStep
									: // Never render nothing. An unknown tool with no dedicated
										// card shows its name, arguments and output instead of
										// vanishing while the header still counts it.
										(NODE_BY_KIND[g.kind] ?? GenericStep);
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
