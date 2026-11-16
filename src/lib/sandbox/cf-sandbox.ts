/**
 * Sandbox container DO — Sandbox SDK 1.0 (durable_object scheduling policy).
 *
 * One DO per threadId. It starts its own container, runs commands via
 * `container.exec()`, reads/writes files via `Files`, and mounts the user's R2
 * upload prefix via `S3Mount`. The chat tools reach this through
 * `SandboxSession` (`session.ts`), which calls these RPC methods.
 *
 * Ported from siora-chat `workers/sandbox/src/index.ts`, rewritten for the
 * 1.0 API: no `getSandbox()`, no WebSocket dispatch — the class owns the
 * container directly and the Worker calls these methods on the stub.
 */
import { DurableObject } from "cloudflare:workers";
import { Files, S3Mount } from "@cloudflare/sandbox";
import type { AppBindings } from "#/lib/bindings";
import { getSkill, isValidSkillId, skillZipKey } from "#/lib/skills/catalog";
import {
	COMMAND_TIMEOUT_SEC,
	INACTIVITY_TIMEOUT_MS,
	INSTANCE,
	MAX_CONCURRENT_TASKS,
	MAX_FILE_SIZE,
	TASK_DEFAULT_TIMEOUT_SEC,
	TASK_DIR,
	TASK_MAX_TIMEOUT_SEC,
	TIMEOUT_EXIT_CODE,
} from "./config";
import { fromFileError } from "./errors";

const BINARY_EXTENSIONS = new Set([
	"pdf",
	"png",
	"jpg",
	"jpeg",
	"gif",
	"svg",
	"webp",
	"bmp",
	"tiff",
	"ico",
	"zip",
	"exe",
	"bin",
	"mp3",
	"mp4",
	"mov",
	"avi",
	"wav",
	"ogg",
	"flac",
	"m4a",
	"webm",
	"mkv",
	"rar",
	"7z",
	"tar",
	"gz",
	"doc",
	"docx",
	"ppt",
	"pptx",
	"xls",
	"xlsx",
]);

const CONTENT_TYPES: Record<string, string> = {
	pdf: "application/pdf",
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	svg: "image/svg+xml",
	json: "application/json",
	txt: "text/plain; charset=utf-8",
	html: "text/html; charset=utf-8",
	css: "text/css; charset=utf-8",
	js: "application/javascript",
	ts: "application/typescript",
	md: "text/markdown; charset=utf-8",
	csv: "text/csv; charset=utf-8",
	xml: "application/xml; charset=utf-8",
	doc: "application/msword",
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	ppt: "application/vnd.ms-powerpoint",
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	xls: "application/vnd.ms-excel",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function validatePath(path: string): boolean {
	if (path.includes("..")) return false;
	if (
		path.startsWith("/") &&
		!path.startsWith("/home/") &&
		!path.startsWith("/workspace/")
	)
		return false;
	return true;
}

function getExt(filename: string): string {
	return filename.split(".").pop()?.toLowerCase() ?? "";
}

export type SandboxRpcResult = Record<string, unknown>;

export type TaskStatus =
	| "running"
	| "succeeded"
	| "failed"
	| "cancelled"
	| "lost"
	| "timed_out";

export interface TaskRow {
	taskId: string;
	threadId: string;
	userId: string;
	command: string;
	label: string;
	pid: number;
	startedAt: number;
	endedAt: number | null;
	timeoutSec: number;
	status: TaskStatus;
	exitCode: number | null;
	/** True once the result has been handed to ChatGeneration. */
	delivered?: boolean;
}

/** Shell-quote a string for safe interpolation into a single-quoted context. */
function sq(value: string): string {
	return `'${value.replace(/'/g, `'\\''`)}'`;
}

export class Sandbox extends DurableObject<AppBindings> {
	private readonly files: Files;
	private readonly mounts: S3Mount;
	private setup: Promise<void> | null = null;

	constructor(ctx: DurableObjectState, env: AppBindings) {
		super(ctx, env);
		const container = ctx.container;
		if (!container) throw new Error("The container binding is not configured");
		// ctx.container stays the same object while the Durable Object runs.
		this.files = new Files(container);
		const s3Gateway = (ctx.exports as Record<string, unknown>).S3Gateway;
		this.mounts = new S3Mount(container, s3Gateway as never);

		// A restarted Durable Object sets the timeout again.
		if (container.running) {
			void ctx.blockConcurrencyWhile(() =>
				container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS),
			);
		}
	}

	private get container(): Container {
		const container = this.ctx.container;
		if (!container) throw new Error("The container binding is not configured");
		return container;
	}

	private ensureRunning(): Promise<void> {
		if (this.setup === null || !this.container.running) {
			this.setup = this.startContainer().catch((error) => {
				this.setup = null;
				throw error;
			});
		}
		return this.setup;
	}

	private async startContainer(): Promise<void> {
		const newContainer = !this.container.running;

		if (newContainer) {
			this.container.start({
				image: this.container.images.sandbox,
				instance: INSTANCE,
				enableInternet: true,
			});
		}

		try {
			await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
		} catch (error) {
			await this.container.destroy();
			throw error;
		}
	}

	private decode(bytes: ArrayBuffer): string {
		return new TextDecoder().decode(bytes);
	}

	private async run(
		command: string,
	): Promise<{
		output: string;
		error: string;
		exitCode: number;
		timedOut: boolean;
	}> {
		await this.ensureRunning();
		const process = await this.container.exec(
			[
				"timeout",
				`--kill-after=5`,
				String(COMMAND_TIMEOUT_SEC),
				"bash",
				"-c",
				command,
			],
			{ cwd: "/workspace", stderr: "pipe", stdout: "pipe" },
		);
		const result = await process.output();
		return {
			output: this.decode(result.stdout),
			error: this.decode(result.stderr),
			exitCode: result.exitCode,
			timedOut: result.exitCode === TIMEOUT_EXIT_CODE,
		};
	}

	// ── RPC methods (called by SandboxSession) ───────────────────────────────

	/** R2 mount lives per user+thread; the session sends userId+threadId. */
	async init({
		userId,
		threadId,
	}: {
		userId: string;
		threadId: string;
	}): Promise<SandboxRpcResult> {
		await this.ensureRunning();
		const mountPath = "/workspace/uploads";
		const keyPrefix = `${userId}/${threadId}`;

		// The R2 mount is an enhancement, not a prerequisite. Without credentials
		// (local dev, or a worker missing the R2 secrets) the sandbox is still
		// fully usable for bash + files — the mount just silently degrades to
		// "no uploads visible". Never let a mount failure block a tool call.
		let mounted = false;
		const creds = {
			accessKeyId: this.env.R2_ACCESS_KEY_ID,
			secretAccessKey: this.env.R2_SECRET_ACCESS_KEY,
		};
		if (this.env.R2_ACCOUNT_ID && creds.accessKeyId && creds.secretAccessKey) {
			try {
				await this.mounts.mount({
					mountPath,
					source: {
						type: "s3",
						endpoint: `https://${this.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
						region: "auto",
						bucket: this.env.R2_BUCKET_NAME ?? "siora-chat-bucket",
						credentials: {
							type: "static",
							accessKeyId: creds.accessKeyId as string,
							secretAccessKey: creds.secretAccessKey as string,
						},
					},
					keyPrefix,
					access: "read-only",
				});
				mounted = true;
			} catch (e: unknown) {
				// Reconnect (already mounted) is fine; anything else degrades gracefully.
				const msg = e instanceof Error ? e.message : String(e);
				mounted = /conflict|already/i.test(msg);
				if (!mounted) console.warn(`[sandbox] R2 mount skipped: ${msg}`);
			}
		}

		await this.files.mkdir("/workspace", { recursive: true });

		// Manifest of the user's uploaded files (only when mounted).
		const files: { filename: string; size: number; path: string }[] = [];
		if (mounted) {
			const r2Prefix = `${keyPrefix}/`;
			const objects = await this.env.R2?.list({ prefix: r2Prefix });
			if (objects) {
				for (const obj of objects.objects) {
					files.push({
						filename: obj.key.slice(r2Prefix.length),
						size: obj.size,
						path: `${mountPath}/${obj.key.slice(r2Prefix.length)}`,
					});
				}
			}
		}

		return {
			success: true,
			files,
			mountPath,
			mounted,
			message: mounted
				? `R2 mounted readonly at ${mountPath} — cp to /workspace/ before editing`
				: "Sandbox ready (R2 mount unavailable)",
		};
	}

	async bash({ command }: { command: string }): Promise<SandboxRpcResult> {
		const result = await this.run(`cd /workspace 2>/dev/null; ${command}`);
		return { ...result };
	}

	async createFile({
		path,
		content,
	}: {
		path: string;
		content: string;
	}): Promise<SandboxRpcResult> {
		if (!validatePath(path))
			return { error: "Invalid path: traversal not allowed" };
		await this.ensureRunning();
		const dir = path.split("/").slice(0, -1).join("/");
		if (dir) await this.files.mkdir(dir, { recursive: true });
		await this.files.writeFile(path, content);
		return { success: true, message: `File created at ${path}` };
	}

	async strReplace({
		path,
		target,
		replacement,
	}: {
		path: string;
		target: string;
		replacement: string;
	}): Promise<SandboxRpcResult> {
		await this.ensureRunning();
		let content: string;
		try {
			content = await (await this.files.readFile(path)).text();
		} catch (err: unknown) {
			const e = fromFileError(err, path);
			return { error: e.message, code: e.code, retryable: e.retryable };
		}
		if (!content.includes(target))
			return { error: "Target string not found in file" };
		const occurrences = content.split(target).length - 1;
		if (occurrences > 1)
			return { error: `Target found ${occurrences} times — must be unique` };
		await this.files.writeFile(path, content.replace(target, replacement));
		return { success: true, message: `Replaced in ${path}` };
	}

	async view({
		path,
		startLine,
		endLine,
	}: {
		path: string;
		startLine?: number;
		endLine?: number;
	}): Promise<SandboxRpcResult> {
		await this.ensureRunning();
		if (path.endsWith("/")) {
			const ls = await this.run(`ls -la ${path}`);
			return { content: ls.output };
		}
		const ext = getExt(path);
		if (BINARY_EXTENSIONS.has(ext)) {
			return {
				error: `Cannot view binary file (.${ext}). Use present_files to upload it.`,
			};
		}
		let content: string;
		try {
			content = await (await this.files.readFile(path)).text();
		} catch (err: unknown) {
			const e = fromFileError(err, path);
			return { error: e.message, code: e.code, retryable: e.retryable };
		}
		if (startLine !== undefined && endLine !== undefined) {
			const start = Math.max(0, Number(startLine) - 1);
			const end = Number(endLine);
			if (!Number.isNaN(start) && !Number.isNaN(end)) {
				content = content.split("\n").slice(start, end).join("\n");
			}
		}
		return { content };
	}

	async presentFiles({
		path,
		userId,
		threadId,
	}: {
		path: string;
		userId: string;
		threadId: string;
	}): Promise<SandboxRpcResult> {
		if (!validatePath(path))
			return { error: "Invalid path: traversal not allowed" };
		await this.ensureRunning();
		const filename = path.split("/").pop() ?? "file";
		const ext = getExt(filename);
		const isBinary = BINARY_EXTENSIONS.has(ext);
		const contentType = CONTENT_TYPES[ext] ?? "application/octet-stream";

		let bytes: Uint8Array;
		try {
			if (isBinary) {
				bytes = new Uint8Array(
					await (await this.files.readFile(path)).arrayBuffer(),
				);
			} else {
				bytes = new TextEncoder().encode(
					await (await this.files.readFile(path)).text(),
				);
			}
		} catch (err: unknown) {
			const e = fromFileError(err, path);
			return { error: e.message, code: e.code, retryable: e.retryable };
		}

		if (bytes.byteLength > MAX_FILE_SIZE) {
			return {
				error: `File exceeds 50MB limit (${(bytes.byteLength / 1024 / 1024).toFixed(1)}MB)`,
			};
		}

		// Unique key keeps objects immutable (1-year edge cache).
		const uniqueName = `${crypto.randomUUID()}-${filename}`;
		const key = `${userId}/${threadId}/${uniqueName}`;

		await this.env.R2?.put(key, bytes, { httpMetadata: { contentType } });

		const publicUrl = `${this.env.R2_PUBLIC_URL ?? "https://api.sioralabs.com"}/${key}`;
		return {
			success: true,
			url: publicUrl,
			filename,
			key,
			sizeBytes: bytes.byteLength,
		};
	}

	/**
	 * Load one skill's folder into the container. Downloads its zip from R2,
	 * unzips it into `/workspace/.skills/<skillId>/`, and returns SKILL.md.
	 * Session-cached on the container filesystem (survives DO sleep, unlike an
	 * in-memory flag) — the marker is the extracted `SKILL.md` itself.
	 */ async loadSkill({
		skillId,
	}: {
		skillId: string;
	}): Promise<SandboxRpcResult> {
		if (!isValidSkillId(skillId))
			return { error: `Invalid skillId: ${skillId}` };

		await this.ensureRunning();
		const skillDir = `/workspace/.skills/${skillId}`;
		const skillMdPath = `${skillDir}/SKILL.md`;

		// Cached already on disk? Return it without touching R2.
		try {
			await this.files.stat(skillMdPath);
			const skillMd = await (await this.files.readFile(skillMdPath)).text();
			return {
				success: true,
				skillId,
				skillMd,
				loadedPath: skillDir,
				cached: true,
			};
		} catch (err: unknown) {
			const e = fromFileError(err, skillMdPath);
			// Not yet loaded is expected — fall through to download. Any other
			// failure must surface instead of silently re-downloading the skill.
			if (e.code !== "ENOENT") {
				return { error: e.message, code: e.code, retryable: e.retryable };
			}
		}

		const skill = getSkill(skillId);
		if (!skill) return { error: `Unknown skillId: ${skillId}` };

		const key = skillZipKey(skill);
		const object = await this.env.R2?.get(key);
		if (!object) return { error: `Skill '${skillId}' is not seeded in R2` };
		const bytes = new Uint8Array(await object.arrayBuffer());
		await this.files.writeFile(`/tmp/${skillId}.zip`, bytes);

		const extract = await this.run(
			`mkdir -p ${skillDir} && cd /tmp && python3 -m zipfile -e ${skillId}.zip ${skillDir}`,
		);
		if (extract.exitCode !== 0) {
			return { error: `Unzip failed: ${extract.error || extract.output}` };
		}

		try {
			const skillMd = await (await this.files.readFile(skillMdPath)).text();
			return {
				success: true,
				skillId,
				skillMd,
				loadedPath: skillDir,
				cached: false,
			};
		} catch (err: unknown) {
			const e = fromFileError(err, skillMdPath);
			return { error: e.message, code: e.code, retryable: e.retryable };
		}
	}

	// ── Background tasks ─────────────────────────────────────────────────────
	//
	// `exec()` has no detach and no kill-by-id: the ContainerProcess handle dies
	// with the DO invocation that created it. So a task is launched with
	// `setsid nohup … &` (which returns in milliseconds) and tracked by a pid
	// file the container can address later. The pid file is the registry; DO
	// storage is the durable record.

	private async taskRow(taskId: string): Promise<TaskRow | null> {
		const row = await this.ctx.storage.get<TaskRow>(`task:${taskId}`);
		return row ?? null;
	}

	private async saveTask(row: TaskRow): Promise<void> {
		await this.ctx.storage.put(`task:${row.taskId}`, row);
	}

	/** `kill -0` — does the process still exist? */
	private async isAlive(pid: number): Promise<boolean> {
		try {
			const res = await this.run(`kill -0 ${pid} 2>/dev/null`);
			return res.exitCode === 0;
		} catch {
			return false;
		}
	}

	/** SIGTERM the group, give it a moment, then SIGKILL. */
	private async killGroup(pid: number): Promise<void> {
		await this.run(
			`kill -TERM -- -${pid} 2>/dev/null || kill -TERM ${pid} 2>/dev/null; sleep 2; ` +
				`kill -KILL -- -${pid} 2>/dev/null || kill -KILL ${pid} 2>/dev/null; true`,
		);
	}

	/**
	 * Read the tail of a task's log. The log lives on the container filesystem,
	 * so a restarted container loses it — a `lost` task reports an empty tail
	 * rather than an error.
	 */
	private async taskTail(taskId: string, lines: number): Promise<string> {
		const res = await this.run(
			`tail -n ${Math.max(1, Math.min(lines, 2000))} ${sq(`${TASK_DIR}/${taskId}.log`)} 2>/dev/null`,
		);
		return res.output;
	}

	/**
	 * Reconcile a stored row against reality. A row says `running` only if the
	 * pid is actually alive; a task past its timeout is killed and marked
	 * `timed_out`; anything else that vanished is `lost`.
	 *
	 * Timeout enforcement lives here, in the probe, rather than in the container:
	 * one place, and it does not depend on the container's own clock.
	 */
	private async reconcile(row: TaskRow): Promise<TaskRow> {
		if (row.status !== "running") return row;

		const alive = await this.isAlive(row.pid);
		const elapsedMs = Date.now() - row.startedAt;

		if (alive && elapsedMs > row.timeoutSec * 1000) {
			await this.killGroup(row.pid);
			const timedOut: TaskRow = {
				...row,
				status: "timed_out",
				endedAt: Date.now(),
				exitCode: null,
			};
			await this.saveTask(timedOut);
			return timedOut;
		}

		if (!alive) {
			// The wrapper writes `<id>.exit` when the command ends, so a clean exit
			// is readable. No file + no process means the container was reaped.
			const exitOut = await this.run(
				`cat ${sq(`${TASK_DIR}/${row.taskId}.exit`)} 2>/dev/null`,
			);
			const exitCode = Number.parseInt(exitOut.output.trim(), 10);

			if (Number.isFinite(exitCode)) {
				const done: TaskRow = {
					...row,
					status: exitCode === 0 ? "succeeded" : "failed",
					endedAt: Date.now(),
					exitCode,
				};
				await this.saveTask(done);
				return done;
			}

			const lost: TaskRow = {
				...row,
				status: "lost",
				endedAt: Date.now(),
				exitCode: null,
			};
			await this.saveTask(lost);
			return lost;
		}

		return row;
	}

	/**
	 * Deliver a terminal task's result to the ChatGeneration DO, which either
	 * injects it into a running turn or opens a new one.
	 *
	 * Marked `delivered` first: a duplicate delivery would splice the same result
	 * into the conversation twice. The receiving side is also idempotent on
	 * taskId, so a retry after a crash is safe.
	 */
	private async deliver(row: TaskRow): Promise<TaskRow> {
		if (row.status === "running" || row.delivered) return row;

		const marked: TaskRow = { ...row, delivered: true };
		await this.saveTask(marked);

		const tail = await this.taskTail(row.taskId, 12).catch(() => "");
		const payload = {
			taskId: row.taskId,
			label: row.label,
			status: row.status,
			exitCode: row.exitCode,
			tail,
			threadId: row.threadId,
			startedAt: row.startedAt,
			completedAt: row.endedAt ?? Date.now(),
		};

		try {
			const ns = this.env.CHAT_GENERATION as DurableObjectNamespace | undefined;
			if (!ns) return marked;
			const id = ns.idFromName(row.threadId);
			await ns.get(id).fetch("https://chat-generate.internal/task-result", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
		} catch (e: unknown) {
			// Delivery failed — clear the flag so the next alarm retries.
			const msg = e instanceof Error ? e.message : String(e);
			console.warn(
				`[sandbox] task result delivery failed for ${row.taskId}: ${msg}`,
			);
			await this.saveTask({ ...row, delivered: false });
			return { ...row, delivered: false };
		}

		return marked;
	}

	/**
	 * Alarm — the watcher for detached tasks. `exec()` cannot tell us when a
	 * background process ends, so the DO polls: reconcile every running row,
	 * deliver any that finished, and re-arm while any remain.
	 *
	 * 5s is cheap (each probe is one `kill -0` exec) and makes the in-thread
	 * result feel immediate rather than polled.
	 */
	async alarm(): Promise<void> {
		const all = await this.ctx.storage.list<TaskRow>({ prefix: "task:" });
		let stillRunning = false;

		for (const stored of all.values()) {
			const row = await this.reconcile(stored);
			if (row.status === "running") {
				stillRunning = true;
				continue;
			}
			await this.deliver(row);
		}

		if (stillRunning) {
			await this.ctx.storage.setAlarm(Date.now() + 5000);
			// Keep the container from being reaped mid-task.
			await this.container
				.setInactivityTimeout(INACTIVITY_TIMEOUT_MS)
				.catch(() => undefined);
		}
	}

	async taskStart({
		command,
		label,
		timeoutSec,
		userId,
		threadId,
	}: {
		command: string;
		label?: string;
		timeoutSec?: number;
		userId: string;
		threadId: string;
	}): Promise<SandboxRpcResult> {
		await this.ensureRunning();

		// Concurrency is checked against *live* rows: a stale `running` row whose
		// pid died must not count against the limit.
		const all = await this.ctx.storage.list<TaskRow>({ prefix: "task:" });
		const running: TaskRow[] = [];
		for (const row of all.values()) {
			const reconciled = await this.reconcile(row);
			if (reconciled.status === "running") running.push(reconciled);
		}
		if (running.length >= MAX_CONCURRENT_TASKS) {
			return {
				error:
					`${MAX_CONCURRENT_TASKS} tasks already running (ids: ` +
					`${running.map((r) => r.taskId).join(", ")}); cancel one, or run this in the foreground.`,
			};
		}

		const clamped = Math.max(
			1,
			Math.min(
				Math.round(timeoutSec ?? TASK_DEFAULT_TIMEOUT_SEC),
				TASK_MAX_TIMEOUT_SEC,
			),
		);
		const taskId = crypto.randomUUID().slice(0, 8);
		const logPath = `${TASK_DIR}/${taskId}.log`;
		const pidPath = `${TASK_DIR}/${taskId}.pid`;

		// setsid puts the task in its own process group so `kill -- -<pid>` reaps
		// grandchildren (a build spawning node processes). setsid forks when it
		// is not already a group leader, so `$!` would name the short-lived
		// launcher — not the session leader. The command therefore writes its
		// own `$$` to `<id>.pid` from inside the session, which is exactly the
		// pid `kill -- -<pid>` needs.
		//
		// A detached process cannot hand its exit code back to anyone, so the
		// wrapper writes it to `<id>.exit` when the command finishes. That file
		// is how the watcher knows a task ended, and how it knows whether it
		// succeeded.
		const launch = await this.run(
			`mkdir -p ${TASK_DIR} && cd /workspace 2>/dev/null; ` +
				`setsid bash -c ${sq(`echo $$ > ${sq(pidPath)}; bash -c ${sq(command)}; echo $? > ${sq(`${TASK_DIR}/${taskId}.exit`)}`)} ` +
				`> ${sq(logPath)} 2>&1 < /dev/null &`,
		);
		if (launch.exitCode !== 0) {
			return {
				error: `Failed to launch task: ${launch.error || launch.output}`,
			};
		}

		// The session leader may not have written the pid file in the same tick
		// the launcher returned. Give it one short retry before giving up.
		let pidOut = await this.run(`cat ${sq(pidPath)} 2>/dev/null`);
		if (!pidOut.output.trim()) {
			await new Promise((r) => setTimeout(r, 150));
			pidOut = await this.run(`cat ${sq(pidPath)} 2>/dev/null`);
		}
		const pid = Number.parseInt(pidOut.output.trim(), 10);
		if (!Number.isFinite(pid) || pid <= 0) {
			return { error: "Failed to capture task pid" };
		}

		const row: TaskRow = {
			taskId,
			threadId,
			userId,
			command,
			label: label?.trim() || command.slice(0, 80),
			pid,
			startedAt: Date.now(),
			endedAt: null,
			timeoutSec: clamped,
			status: "running",
			exitCode: null,
		};
		await this.saveTask(row);

		// Keep the container alive while the task runs. At the 300s default the
		// task finishes inside the 10m window anyway; this matters for tasks
		// explicitly given a longer timeout.
		await this.container
			.setInactivityTimeout(INACTIVITY_TIMEOUT_MS)
			.catch(() => undefined);

		// Arm the watcher. `exec()` cannot report when a detached process ends, so
		// the DO polls; the first tick lands 5s from now.
		await this.ctx.storage.setAlarm(Date.now() + 5000);

		return {
			taskId,
			pid,
			startedAt: row.startedAt,
			logPath,
			timeoutSec: clamped,
		};
	}

	async taskStatus({
		taskId,
		tailLines = 40,
	}: {
		taskId: string;
		tailLines?: number;
	}): Promise<SandboxRpcResult> {
		const stored = await this.taskRow(taskId);
		if (!stored) return { error: `Unknown taskId: ${taskId}` };

		const row = await this.reconcile(stored);
		const tail =
			row.status === "lost" ? "" : await this.taskTail(taskId, tailLines);

		return {
			taskId: row.taskId,
			label: row.label,
			status: row.status,
			exitCode: row.exitCode,
			startedAt: row.startedAt,
			endedAt: row.endedAt,
			elapsedSec: Math.round(
				((row.endedAt ?? Date.now()) - row.startedAt) / 1000,
			),
			tail,
		};
	}

	async taskCancel({
		taskId,
		userId,
	}: {
		taskId: string;
		userId: string;
	}): Promise<SandboxRpcResult> {
		const stored = await this.taskRow(taskId);
		if (!stored) return { error: `Unknown taskId: ${taskId}` };
		// The DO is keyed by threadId, which already scopes most callers, but a
		// task id is guessable and the row carries its owner — assert it rather
		// than trust the key.
		if (stored.userId !== userId) {
			return { error: `Unknown taskId: ${taskId}` };
		}

		const row = await this.reconcile(stored);
		if (row.status !== "running") {
			return { taskId, cancelled: false, status: row.status };
		}

		await this.killGroup(row.pid);
		const cancelled: TaskRow = {
			...row,
			status: "cancelled",
			endedAt: Date.now(),
		};
		await this.saveTask(cancelled);
		// A cancelled task still reports back — the model should learn the work
		// stopped rather than wait for a result that will never come.
		await this.deliver(cancelled);
		return { taskId, cancelled: true, status: "cancelled" };
	}

	async taskList(): Promise<SandboxRpcResult> {
		const all = await this.ctx.storage.list<TaskRow>({ prefix: "task:" });
		const tasks: Array<Record<string, unknown>> = [];
		for (const row of all.values()) {
			const reconciled = await this.reconcile(row);
			tasks.push({
				taskId: reconciled.taskId,
				label: reconciled.label,
				status: reconciled.status,
				exitCode: reconciled.exitCode,
				elapsedSec: Math.round(
					((reconciled.endedAt ?? Date.now()) - reconciled.startedAt) / 1000,
				),
			});
		}
		tasks.sort((a, b) => (b.elapsedSec as number) - (a.elapsedSec as number));
		return { tasks };
	}
}
