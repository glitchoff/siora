"use client";

import { Ban, Check, Download, Eye, Loader2, Terminal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "#/components/ui/button";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import { formatSize, getFileMeta } from "#/lib/files/preview";
import { useChatStore } from "#/lib/stores/chat";
import { useFilePreviewStore } from "#/lib/stores/file-preview";
import { useTaskStore } from "#/lib/stores/tasks";
import { cn } from "#/lib/utils";
import {
	Artifact,
	ArtifactActions,
	ArtifactContent,
	ArtifactHeader,
	ArtifactTitle,
} from "./artifact";
import { isLoading, out } from "./tool-part-utils";

// ── Background task card ─────────────────────────────────────────────────────

type TaskStatus =
	| "running"
	| "succeeded"
	| "failed"
	| "cancelled"
	| "timed_out"
	| "lost";

const STATUS_LABEL: Record<TaskStatus, string> = {
	running: "Running",
	succeeded: "Done",
	failed: "Failed",
	cancelled: "Cancelled",
	timed_out: "Timed out",
	lost: "Lost",
};

const STATUS_STYLE: Record<TaskStatus, string> = {
	running:
		"bg-[color-mix(in_oklab,var(--lagoon)_14%,transparent)] text-[var(--lagoon-deep)]",
	succeeded:
		"bg-[color-mix(in_oklab,var(--success,oklch(0.72_0.17_150))_16%,transparent)] text-[var(--success,oklch(0.5_0.15_150))]",
	failed:
		"bg-[color-mix(in_oklab,var(--destructive)_14%,transparent)] text-[var(--destructive)]",
	cancelled: "bg-muted text-muted-foreground",
	timed_out:
		"bg-[color-mix(in_oklab,var(--warning,oklch(0.78_0.15_80))_18%,transparent)] text-[var(--warning,oklch(0.5_0.12_70))]",
	lost: "bg-muted text-muted-foreground",
};

export function asTaskStatus(value: unknown): TaskStatus {
	return value === "succeeded" ||
		value === "failed" ||
		value === "cancelled" ||
		value === "timed_out" ||
		value === "lost"
		? value
		: "running";
}

/** Seconds → "1m 04s" / "12s". */
function formatElapsed(sec: number): string {
	const s = Math.max(0, Math.round(sec));
	if (s < 60) return `${s}s`;
	return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

export function TaskCard({
	taskId,
	label,
	command,
	status,
	startedAt,
	elapsedSec,
	tail,
	threadId,
}: {
	taskId: string;
	label: string;
	command?: string;
	status: TaskStatus;
	startedAt?: number;
	elapsedSec?: number;
	tail?: string;
	threadId?: string | null;
}) {
	// A `chat:task` frame is fresher than the tool part, which only advances
	// when the model takes another step. Prefer it when present.
	const live = useTaskStore((s) => s.tasks[taskId]);
	const effectiveStatus = live?.status ?? status;
	const effectiveTail = live?.tail ?? tail;
	const effectiveLabel = live?.label ?? label;
	const effectiveElapsed = live?.elapsedSec ?? elapsedSec;

	// A terminal status in *either* source is the truth for every card on this
	// taskId. The store is fed by WS frames; the part is fed by the thread. A
	// card that missed the frame (reload, sibling card, result landed first)
	// would otherwise keep offering Cancel on a finished task.
	useEffect(() => {
		if (status === "running") return;
		if (live?.status === status) return;
		useTaskStore.getState().apply({ taskId, status });
	}, [live?.status, status, taskId]);

	// Ticks locally while running — no server polling needed for a clock.
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (effectiveStatus !== "running") return;
		const id = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, [effectiveStatus]);

	// While running, the WS frame only carries the tail on completion, so the
	// card would otherwise sit on an empty stub. Poll the status route for the
	// live tail; a status change here also ends the poll (status leaves running).
	const polledInFlight = useRef(false);
	useEffect(() => {
		if (effectiveStatus !== "running" || !threadId) return;
		let cancelled = false;
		let timer: ReturnType<typeof setTimeout>;

		const poll = async () => {
			if (polledInFlight.current) return;
			polledInFlight.current = true;
			try {
				const res = await fetch("/api/sandbox/tasks/status", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ threadId, taskId }),
				});
				// Route may be missing or error — status is best-effort, stay quiet.
				if (!res.ok) return;
				const data = (await res.json().catch(() => ({}))) as {
					status?: unknown;
					tail?: unknown;
				};
				if (cancelled) return;
				const currentStatus = useTaskStore.getState().tasks[taskId]?.status;
				if (typeof data.tail === "string") {
					useTaskStore
						.getState()
						.apply({ taskId, status: currentStatus ?? "running", tail: data.tail });
				}
				if (data.status != null) {
					const next = asTaskStatus(data.status);
					if (next !== currentStatus) {
						useTaskStore.getState().apply({ taskId, status: next });
					}
				}
			} catch {
				// Nothing useful to say — reconcile on the next tick or WS frame.
			} finally {
				polledInFlight.current = false;
				if (!cancelled) timer = setTimeout(poll, 3000);
			}
		};

		timer = setTimeout(poll, 3000);
		return () => {
			cancelled = true;
			clearTimeout(timer);
			polledInFlight.current = false;
		};
	}, [effectiveStatus, threadId, taskId]);

	const [cancelling, setCancelling] = useState(false);
	const [showLog, setShowLog] = useState(false);

	// Keep an open log pinned to the newest output while the task runs.
	const logRef = useRef<HTMLPreElement>(null);
	useEffect(() => {
		if (effectiveStatus !== "running" || !showLog) return;
		const el = logRef.current;
		if (el) el.scrollTop = el.scrollHeight;
	}, [effectiveTail, showLog, effectiveStatus]);

	// The store can hold a *newer* status than this card's part, so a stale
	// "still running" here would offer Cancel on a finished task.
	useEffect(() => {
		if (cancelling && effectiveStatus !== "running") setCancelling(false);
	}, [cancelling, effectiveStatus]);

	const liveElapsed =
		effectiveStatus === "running" && startedAt
			? (now - startedAt) / 1000
			: (effectiveElapsed ?? 0);

	const cancel = async () => {
		if (!threadId || cancelling) return;
		setCancelling(true);
		try {
			const res = await fetch("/api/sandbox/tasks/cancel", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ threadId, taskId }),
			});
			// The DO is the authority on whether the task was still running. A
			// stale Cancel returns `cancelled: false` with the real status — apply
			// it so the card corrects itself instead of reverting to Running.
			const data = (await res.json().catch(() => ({}))) as {
				cancelled?: boolean;
				status?: unknown;
			};
			if (data.status) {
				useTaskStore.getState().apply({
					taskId,
					status: asTaskStatus(data.status),
				});
			}
		} catch {
			// The card will reconcile on the next result; nothing useful to say here.
		} finally {
			setCancelling(false);
		}
	};

	return (
		<Artifact className="not-prose my-3 bg-[var(--surface)] border-[var(--line)]">
			<ArtifactHeader className="gap-3 border-b-0 bg-transparent px-3 py-2.5">
				<div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--lagoon)_12%,transparent)] text-[var(--lagoon-deep)] ring-1 ring-[color-mix(in_oklab,var(--lagoon)_25%,transparent)]">
					{effectiveStatus === "running" ? (
						<Loader2 className="size-4 animate-spin" />
					) : effectiveStatus === "succeeded" ? (
						<Check className="size-4" />
					) : effectiveStatus === "failed" ||
						effectiveStatus === "timed_out" ? (
						<X className="size-4" />
					) : (
						<Ban className="size-4" />
					)}
				</div>

				<div className="flex min-w-0 flex-1 flex-col">
					<ArtifactTitle className="truncate text-[var(--sea-ink)]">
						{effectiveLabel}
					</ArtifactTitle>
					<span className="truncate text-[11px] text-[var(--sea-ink-soft)] tabular-nums">
						<span
							className={cn(
								"mr-1.5 inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium",
								STATUS_STYLE[effectiveStatus],
							)}
						>
							{STATUS_LABEL[effectiveStatus]}
						</span>
						{formatElapsed(liveElapsed)}
						{taskId ? ` · ${taskId}` : ""}
					</span>
				</div>

				<ArtifactActions className="shrink-0 gap-1">
					{effectiveStatus === "running" && threadId && (
						<Button
							variant="outline"
							size="sm"
							disabled={cancelling}
							onClick={cancel}
							className="tap-44 h-11 gap-1.5 px-2.5 text-[0.8rem] md:h-8"
						>
							{cancelling ? (
								<Loader2 className="size-3.5 animate-spin" />
							) : (
								<Ban className="size-3.5" />
							)}
							Cancel
						</Button>
					)}
					{effectiveTail && (
						<Button
							variant="ghost"
							size="sm"
							onClick={() => setShowLog((v) => !v)}
							className="tap-44 h-11 px-2 text-[0.8rem] md:h-8"
						>
							{showLog ? "Hide log" : "Log"}
						</Button>
					)}
				</ArtifactActions>
			</ArtifactHeader>

			{command && (
				<ArtifactContent className="border-t border-[var(--line)] px-3 py-2">
					<pre className="overflow-x-auto font-mono text-[11px] text-[var(--sea-ink-soft)]">
						<span className="mr-1.5 select-none text-muted-foreground">$</span>
						{command}
					</pre>
				</ArtifactContent>
			)}

			{showLog && effectiveTail && (
				<ArtifactContent className="border-t border-[var(--line)] px-3 py-2">
					<pre
						ref={logRef}
						className="max-h-64 min-w-0 overflow-x-auto overflow-y-auto overscroll-contain font-mono text-[11px] whitespace-pre text-[var(--sea-ink-soft)]"
					>
						{effectiveTail}
					</pre>
				</ArtifactContent>
			)}
		</Artifact>
	);
}

/**
 * "Run in background" — offers a detached run of a command the model chose to
 * run in the foreground.
 *
 * **It must render while the command is still running.** This was the bug: the
 * caller gated it on `!loading`, so the button only appeared once the tool part
 * was done — which is exactly the moment promoting it stops being useful. The
 * user watched a slow command, could see it was slow, and had no control until
 * it finished. It is now rendered throughout, with copy that matches the state.
 *
 * It starts a **new detached run** of the same command; it cannot adopt the
 * foreground exec, because that process lives in the DO invocation that created
 * it (`exec()` has no detach and no kill-by-id). The copy says so rather than
 * implying a seamless handover.
 *
 * Disabled (not hidden) at the concurrency limit: a button that vanishes when
 * it would not work teaches the user nothing.
 */
export function PromoteToBackground({
	command,
	threadId,
	/** The foreground `sandbox_bash` call is still in flight. */
	running = false,
}: {
	command: string;
	threadId?: string | null;
	running?: boolean;
}) {
	const [state, setState] = useState<"idle" | "starting" | "started" | "error">(
		"idle",
	);
	const [message, setMessage] = useState<string | null>(null);
	const [taskId, setTaskId] = useState<string | null>(null);

	// A task already exists for this exact command — starting a second one is a
	// duplicate, so report the first instead of offering to run it again. The
	// label is the command's first line (set here, and by the card from the
	// part/WS frame).
	const firstLine = command.split("\n")[0].trim();
	const existing = useTaskStore((s) =>
		Object.values(s.tasks).find((t) => t.label?.trim() === firstLine),
	);
	const knownTask = existing ?? (taskId ? { taskId, status: "running" as const } : null);

	if (state === "started" || (knownTask && state !== "error")) {
		return (
			<div className="my-2 text-xs text-muted-foreground">
				{knownTask?.status === "running"
					? "Running in the background — the result will appear in the thread when it finishes."
					: "This command has already been run in the background — its result is in the thread."}
			</div>
		);
	}

	const start = async () => {
		if (!threadId || state === "starting") return;
		setState("starting");
		setMessage(null);
		try {
			const res = await fetch("/api/sandbox/tasks/start", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ threadId, command }),
			});
			const data = (await res.json().catch(() => ({}))) as {
				error?: string;
				taskId?: string;
			};
			if (!res.ok || data.error) {
				setState("error");
				setMessage(data.error ?? "Could not start the task");
				return;
			}
			setState("started");
			if (data.taskId) {
				setTaskId(data.taskId);
				useTaskStore.getState().apply({
					taskId: data.taskId,
					status: "running",
					label: command.split("\n")[0],
				});
			}
		} catch (err) {
			setState("error");
			setMessage(
				err instanceof Error ? err.message : "Could not start the task",
			);
		}
	};

	return (
		<div className="my-2 flex flex-wrap items-center gap-2">
			<Button
				variant={running ? "default" : "outline"}
				size="sm"
				disabled={!threadId || state === "starting"}
				onClick={start}
				className="tap-44 h-11 gap-1.5 px-2.5 text-[0.8rem] md:h-8"
			>
				{state === "starting" ? (
					<Loader2 className="size-3.5 animate-spin" />
				) : (
					<Terminal className="size-3.5" />
				)}
				{running ? "Run detached instead" : "Run in background"}
			</Button>
			{/* While the foreground call is still going, say plainly what the
			    button does: it starts a second, detached run. It cannot adopt the
			    in-flight one, so the user should cancel it if it is redundant. */}
			{running && !message && (
				<span className="text-[11px] text-muted-foreground">
					Starts a detached copy — cancel the running one if you don&apos;t
					need both.
				</span>
			)}
			{message && (
				<span className="text-[11px] text-destructive">{message}</span>
			)}
		</div>
	);
}

registerToolRenderer("sandbox_present_files", ({ part }) => {
	const o = out(part) as {
		url?: string;
		filename?: string;
		key?: string;
		sizeBytes?: number;
	} | null;
	const loading = isLoading(part);
	const path =
		(part.input as { path?: unknown } | undefined)?.path?.toString() ??
		undefined;
	const filename = o?.filename ?? path?.split("/").pop() ?? "file";
	const url = o?.url;
	const sizeBytes = o?.sizeBytes;
	const { ext, icon: Icon } = getFileMeta(filename);

	const togglePreview = useFilePreviewStore((s) => s.togglePreview);
	// Highlighted while this exact file is the one on screen. Read above the
	// early returns below — a hook after a conditional return changes hook order.
	const isOpen = useFilePreviewStore((s) => s.open && s.current?.url === url);

	if (loading) {
		return (
			<Artifact className="not-prose my-3">
				<ArtifactHeader>
					<div className="flex items-center gap-2">
						<Loader2 className="size-4 animate-spin text-muted-foreground" />
						<ArtifactTitle>{filename}</ArtifactTitle>
					</div>
				</ArtifactHeader>
			</Artifact>
		);
	}

	if (!url) return null;

	const toggle = () =>
		togglePreview(url, filename, sizeBytes, useChatStore.getState().currentId);

	return (
		<Artifact
			className={cn(
				"not-prose group/my-file my-3 bg-[var(--surface)] transition-[border-color,box-shadow] duration-150",
				"border-[var(--line)]",
				isOpen &&
					"border-[var(--lagoon)]/45 shadow-[0_0_0_1px_var(--lagoon)]/25",
			)}
		>
			<ArtifactHeader
				role="button"
				tabIndex={0}
				aria-pressed={isOpen}
				title={isOpen ? "Close preview" : "Open preview"}
				onClick={toggle}
				onKeyDown={(e) => {
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						toggle();
					}
				}}
				className="cursor-pointer gap-3 border-b-0 bg-transparent px-3 py-2.5 transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--lagoon)_6%,transparent)]"
			>
				<div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--lagoon)_12%,transparent)] text-[var(--lagoon-deep)] ring-1 ring-[color-mix(in_oklab,var(--lagoon)_25%,transparent)]">
					<Icon className="size-4" />
				</div>

				<div className="flex min-w-0 flex-1 flex-col">
					<ArtifactTitle className="truncate text-[var(--sea-ink)]">
						{filename}
					</ArtifactTitle>
					<span className="truncate text-[11px] text-[var(--sea-ink-soft)] tabular-nums">
						{[
							sizeBytes != null ? formatSize(sizeBytes) : null,
							ext?.toUpperCase(),
						]
							.filter(Boolean)
							.join(" · ")}
					</span>
				</div>

				{isOpen && (
					<span className="hidden shrink-0 items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--lagoon)_14%,transparent)] px-2 py-0.5 text-[10px] font-medium tracking-wide text-[var(--lagoon-deep)] uppercase sm:inline-flex">
						<Eye className="size-3" />
						Viewing
					</span>
				)}

				{/* Its own target — stop the click from also toggling the preview. */}
				<ArtifactActions
					onClick={(e) => e.stopPropagation()}
					onKeyDown={(e) => e.stopPropagation()}
					className="shrink-0 gap-1"
				>
					<Button
						render={
							<a href={url} download={filename}>
								<Download className="size-3.5" />
								Download
							</a>
						}
						variant="outline"
						size="sm"
						className="h-7 gap-1.5 px-2 text-[0.8rem] text-[var(--sea-ink-soft)] hover:text-[var(--sea-ink)]"
					/>
				</ArtifactActions>
			</ArtifactHeader>
		</Artifact>
	);
});
