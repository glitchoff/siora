/**
 * ChatGeneration — a Cloudflare Durable Object that hosts one thread's
 * active chat generation.
 *
 * One thread has at most one active generation, so the DO is named by
 * threadId (`idFromName(threadId)`). Lifecycle:
 *
 *   POST /api/chat  -> Worker validates (prepareChatRequest) then AWAITS
 *                     DO /start, which sets status=running and runs the
 *                     generation under state.waitUntil.
 *   WS connect      -> DO replays buffered chunks (SQLite) from frame 0,
 *                     then follows live via broadcast. If the generation
 *                     is not running, it sends chat:done and closes.
 *   chat:stop       -> aborts the generation (partial persisted via onAbort).
 *
 * Chunks are persisted to SQLite (`chunks` key) so a reconnecting client
 * replays every token from the start even across DO hibernation.
 */

import { buildSystemPrompt } from "#/lib/ai/system";
import type { SioraModel } from "#/lib/ai/model.ts";
import { creditsForStep } from "#/lib/billing/cost.ts";
import { getSession } from "#/lib/auth.ts";
import {
	BillingInsufficientError,
	RequestBilling,
} from "#/lib/billing/orchestrator.ts";
import { getUserTier } from "#/lib/billing/subscriptions.ts";
import { type AppBindings, setDoEnv } from "#/lib/bindings.ts";
import { formatMessagesForModel } from "#/lib/chat/format-messages.ts";
import {
	buildModelCallbacks,
	createGenerationState,
} from "#/lib/chat/model-hooks.ts";
import { prepareConversation } from "#/lib/chat/persist-conversation.ts";
import {
	INTERNAL_USER_ID_HEADER,
	prepareChatRequest,
} from "#/lib/chat/prepare-request.ts";
import type { ChatSocketPayload } from "#/lib/chat/websocket-protocol.ts";
import {
	buildCouncilMemberPrompt,
	buildCouncilSynthesisPrompt,
	type CouncilMember,
} from "#/lib/modes/model-council/synthesis.ts";
import type { CouncilPersist } from "#/lib/chat/model-hooks.ts";
import { saveMessagesQuietly } from "#/lib/db/messages";
import { createLogger } from "#/lib/logger";
import {
	listPendingElicitations,
	registerElicitationChannel,
	submitElicitationResponse,
	unregisterElicitationChannel,
} from "#/lib/mcp/elicitation.ts";
import { DEFAULT_MODE_ID } from "#/lib/modes/catalog";
import { buildModeSystemPrompt, modeAllowsMcp, modeMaxSteps } from "#/lib/modes/resolve";
import {
	formatTaskResult,
	TASK_INBOX_PREFIX,
	type TaskResult,
	taskResultMessage,
} from "#/lib/sandbox/task-inbox";
import { scheduledPersonaSection } from "#/lib/schedules/run";

const SSE_HEADERS = {
	"content-type": "text/event-stream",
	"cache-control": "no-cache",
	connection: "keep-alive",
	"x-vercel-ai-ui-message-stream": "v1",
	"x-accel-buffering": "no",
};

const log = createLogger("chat", "do");

const STORAGE_CHUNKS = "chunks";
const STORAGE_STATUS = "status";
const STORAGE_USER_ID = "userId";
const STORAGE_THREAD_ID = "threadId";

/**
 * Model steps per turn. Steps forced by an injected background-task result are
 * subtracted before this is checked — see `stopWhen` in `runGeneration`.
 */
const MAX_STEPS = 20;

/** Build the user turn for a scheduled run from its action + inputs. */
/**
 * Tools a scheduled run gets.
 *
 * A schedule is unattended, so the tool set must be predictable: `web` is
 * always on (a scheduled research prompt without search is useless), and a
 * non-generic agent keeps whatever its own action declares. Memory tools are
 * added downstream for authenticated users and are not listed here.
 */
function scheduledSources(action: unknown): string[] {
	const act = action as { generic?: boolean; sources?: unknown } | undefined
	if (Array.isArray(act?.sources)) {
		const declared = act.sources.filter((s): s is string => typeof s === "string")
		if (declared.length > 0) return declared
	}
	// Generic scheduled chats (no agent behind them) always get web search.
	return ["web"]
}

function buildScheduledPrompt(
	agentId: string | undefined,
	action: unknown,
	inputs: Record<string, unknown> | undefined,
): string {
	const act = action as
		| { type?: string; prompt?: string; params?: Record<string, unknown> }
		| undefined;
	if (act?.type === "prompt" && act.prompt) return act.prompt;
	if (act?.type) {
		const params = act.params ? `\nParams: ${JSON.stringify(act.params)}` : "";
		const prompt = act.prompt ? `\nInstruction: ${act.prompt}` : "";
		const input = inputs ? `\nInputs: ${JSON.stringify(inputs)}` : "";
		return `Run the scheduled action '${act.type}' for agent '${agentId ?? ""}'.${params}${input}${prompt}`;
	}
	return "Run your scheduled task.";
}

export class ChatGeneration {
	state: DurableObjectState;
	env: AppBindings;

	private abortController: AbortController | null = null;
	/** Live SSE stream controllers for /stream resume connections. */
	private sseControllers = new Set<ReadableStreamDefaultController<string>>();
	/** Thread id of the active (or last) generation — the elicitation streamId. */
	private activeThreadId: string | null = null;

	constructor(state: DurableObjectState, env: AppBindings) {
		this.state = state;
		this.env = env;
		setDoEnv(env);
	}

	// ── WebSocket plumbing ─────────────────────────────────────────────────

	async fetch(request: Request): Promise<Response> {
		const upgrade = request.headers.get("Upgrade");
		if (upgrade === "websocket") {
			return this.handleWebSocket(request);
		}

		const url = new URL(request.url);
		if (url.pathname === "/start" && request.method === "POST") {
			return this.handleStart(request);
		}
		if (url.pathname === "/start-scheduled" && request.method === "POST") {
			return this.handleStartScheduled(request);
		}
		if (url.pathname === "/stop" && request.method === "POST") {
			return this.handleStop(request);
		}
		if (url.pathname === "/stream" && request.method === "GET") {
			return this.handleStream(request);
		}
		if (url.pathname === "/task-result" && request.method === "POST") {
			return this.handleTaskResult(request);
		}
		return new Response("Not found", { status: 404 });
	}

	/**
	 * POST /task-result — a background task finished (called by the Sandbox DO).
	 *
	 * If a turn is running, park the result in the inbox: the generation loop
	 * drains it at the next step boundary and the model reacts in the same turn.
	 * If no turn is running, start one with the result as its input — the task
	 * would otherwise complete into silence.
	 *
	 * Idempotent on taskId: a retried call must not inject the result twice.
	 */
	private async handleTaskResult(request: Request): Promise<Response> {
		let body: TaskResult;
		try {
			body = (await request.json()) as TaskResult;
		} catch {
			return new Response(JSON.stringify({ error: "Invalid JSON" }), {
				status: 400,
			});
		}
		if (!body?.taskId || !body?.threadId) {
			return new Response(
				JSON.stringify({ error: "Missing taskId or threadId" }),
				{ status: 400 },
			);
		}

		const key = `${TASK_INBOX_PREFIX}${body.taskId}`;
		const already = await this.state.storage.get<TaskResult>(key);
		if (already) {
			return new Response(JSON.stringify({ ok: true, duplicate: true }), {
				status: 200,
			});
		}
		await this.state.storage.put(key, body);

		// Persist as a thread message — the durable record, and what a reload
		// shows. Ordinary `assistant` role: a task result is thread content, not
		// prompt content, so `system` would be the wrong level.
		await saveMessagesQuietly(body.threadId, [
			taskResultMessage(body) as never,
		]);

		// Push the state change to every attached client first — the card should
		// flip to Done the moment the task ends, not when the model's next step
		// happens to drain the inbox.
		this.broadcast({
			type: "chat:task",
			data: {
				taskId: body.taskId,
				status: body.status,
				label: body.label,
				exitCode: body.exitCode,
				tail: body.tail,
			},
		} as ChatSocketPayload);

		const status = await this.state.storage.get<string>(STORAGE_STATUS);
		if (status === "running") {
			// The drain picks it up. Nothing else to do.
			return new Response(JSON.stringify({ ok: true, delivered: "inbox" }), {
				status: 200,
			});
		}

		// No turn running — open one. This is a fresh turn, so it costs what any
		// turn costs; it is the price of a result the user is not there to read.
		const userId = await this.state.storage.get<string>(STORAGE_USER_ID);
		const text = formatTaskResult(body);
		const synthetic = new Request("https://chat-generate.internal/api/chat", {
			method: "POST",
			// The userId must travel as the internal HEADER, not as a body field:
			// `prepareChatRequest` resolves identity from the session or that
			// header and never reads a body `userId`. Without it this turn ran
			// anonymously — no history, no user tools, nothing persisted — and
			// after the ownership guard landed it would have been rejected
			// outright. `/start-scheduled` already does this correctly.
			headers: {
				"Content-Type": "application/json",
				...(userId ? { [INTERNAL_USER_ID_HEADER]: userId } : {}),
			},
			body: JSON.stringify({
				threadId: body.threadId,
				messages: [{ role: "user", content: text }],
				// Not a user-authored message: the model should treat it as an event
				// that arrived, not as a new instruction from the person.
				internal: true,
			}),
		});

		this.closeAfterDrain = false;
		await this.state.storage.put(STORAGE_CHUNKS, []);
		await this.state.storage.put(STORAGE_STATUS, "running");
		const promise = this.runGeneration(synthetic, body.threadId);
		this.state.waitUntil(promise);

		return new Response(JSON.stringify({ ok: true, delivered: "turn" }), {
			status: 200,
		});
	}

	/**
	 * Drain the inbox. Called from `prepareStep`, so results are spliced in
	 * between steps rather than mid-step — the model sees them at a point where
	 * it can act on them.
	 *
	 * Returns the formatted results and removes them from storage.
	 */
	private async drainTaskInbox(): Promise<string[]> {
		const entries = await this.state.storage.list<TaskResult>({
			prefix: TASK_INBOX_PREFIX,
		});
		if (entries.size === 0) return [];

		const results = [...entries.values()].sort(
			(a, b) => a.completedAt - b.completedAt,
		);
		await Promise.all(
			[...entries.keys()].map((k) => this.state.storage.delete(k)),
		);
		return results.map(formatTaskResult);
	}

	private async handleWebSocket(request: Request): Promise<Response> {
		// Auth: the DO knows the thread's owner (stored at /start). A reconnecting
		// client must be that user (or a guest, for whom userId is null).
		const storedUserId =
			(await this.state.storage.get<string>(STORAGE_USER_ID)) ?? null;
		if (storedUserId) {
			const session = await getSession(request.headers);
			console.log("[do:ws] auth check", {
				storedUserId,
				sessionUserId: session?.user?.id ?? null,
			});
			if (session?.user?.id !== storedUserId) {
				return new Response("Unauthorized", { status: 403 });
			}
		}

		const [client, server] = Object.values(new WebSocketPair());
		this.state.acceptWebSocket(server);

		const status = await this.state.storage.get<string>(STORAGE_STATUS);

		// Replay is opt-in: a client that missed the reply (its last message is
		// a user message — reload mid-generation, or a crash before persist)
		// connects with ?replay=1. Plain listeners never receive old frames, so
		// finished generations can't trigger reconnect loops.
		const wantsReplay = new URL(request.url).searchParams.get("replay") === "1";
		const shouldReplay = status === "running" || wantsReplay;

		if (shouldReplay) {
			const chunks =
				(await this.state.storage.get<unknown[]>(STORAGE_CHUNKS)) ?? [];
			console.log("[do:ws] connect", {
				status,
				chunkCount: chunks.length,
				wantsReplay,
			});
			// Replay goes ONLY to this socket — broadcasting old frames to tabs
			// already mid-stream would duplicate their text.
			for (const chunk of chunks) {
				this.enqueue(
					server,
					JSON.stringify({ type: "chat:chunk", chunk } as ChatSocketPayload),
				);
			}
			// Replay pending MCP elicitations so a reconnecting client can still
			// answer an in-flight approval/form/url request it missed.
			if (status === "running") {
				for (const { id, request } of listPendingElicitations(
					this.threadId(),
				)) {
					this.enqueue(
						server,
						JSON.stringify({
							type: "chat:elicitation",
							data: { id, request },
						} as ChatSocketPayload),
					);
				}
			}
			// Not running (done/stopped/error): terminate the replayed stream.
			if (status !== "running") {
				this.enqueue(
					server,
					JSON.stringify({ type: "chat:done" } as ChatSocketPayload),
				);
			}
		} else {
			console.log("[do:ws] listener attached", { status });
		}

		return new Response(null, { status: 101, webSocket: client });
	}

	async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
		if (typeof message !== "string") return;
		let payload: ChatSocketPayload;
		try {
			payload = JSON.parse(message) as ChatSocketPayload;
		} catch {
			ws.send(
				JSON.stringify({
					type: "chat:error",
					error: "Invalid JSON",
				} as ChatSocketPayload),
			);
			return;
		}

		switch (payload.type) {
			case "chat:stop":
				this.abortController?.abort();
				log.info("stop requested via ws");
				// Broadcast so every attached client stops, not just the sender.
				await this.state.storage.put(STORAGE_STATUS, "stopped");
				this.broadcast({ type: "chat:done" } as ChatSocketPayload);
				this.closeSse();
				this.closeAfterDrain = true;
				break;
			case "chat:elicitation-response": {
				const { id, action, content } = payload.data;
				const userId =
					(await this.state.storage.get<string>(STORAGE_USER_ID)) ?? null;
				const resolved = submitElicitationResponse(
					this.threadId(),
					id,
					userId,
					{
						action,
						...(content !== undefined ? { content } : {}),
					},
				);
				if (!resolved) {
					log.warn("elicitation response for unknown/expired id", id);
				}
				break;
			}
			default:
				break;
		}
	}

	/** The thread id this DO hosts (also the elicitation streamId). */
	private threadId(): string {
		return this.activeThreadId ?? "";
	}

	async webSocketClose(
		_ws: WebSocket,
		code: number,
		reason: string,
		wasClean: boolean,
	) {
		log.info(`ws close code=${code} reason=${reason} clean=${wasClean}`);
	}

	// ── Internal helpers ───────────────────────────────────────────────────

	private broadcast(payload: ChatSocketPayload) {
		const msg = JSON.stringify(payload);
		for (const s of this.state.getWebSockets()) this.enqueue(s, msg);
	}

	/**
	 * Per-socket paced send queues. Live broadcasts go to every socket;
	 * replays go ONLY to the socket that asked for them (broadcasting a
	 * replay would re-deliver old frames to tabs already mid-stream and
	 * duplicate their text). A single pacer drains all queues in order;
	 * bursts are batched (a 500-frame blast in one go dies in the dev
	 * proxy — client sees 1006, received 0), and a freshly joined socket
	 * waits ~250ms before its first frame so the tunnel is settled.
	 */
	private socketQueues = new Map<
		WebSocket,
		{ queue: string[]; readyAt: number }
	>();
	private pacing = false;
	/** When set, all sockets are closed once every queue drains. */
	private closeAfterDrain = false;

	private enqueue(ws: WebSocket, msg: string) {
		let entry = this.socketQueues.get(ws);
		if (!entry) {
			entry = { queue: [], readyAt: Date.now() + 250 };
			this.socketQueues.set(ws, entry);
		}
		entry.queue.push(msg);
		this.schedulePacer();
	}

	private schedulePacer() {
		if (this.pacing) return;
		this.pacing = true;
		this.state.waitUntil(this.pace());
	}

	private async pace(): Promise<void> {
		let stalled = 0;
		try {
			while (true) {
				const now = Date.now();
				let pending = 0;
				let drained = false;
				for (const [ws, entry] of this.socketQueues) {
					if (entry.queue.length > 0 && now >= entry.readyAt) {
						const batch = entry.queue.splice(0, 20);
						for (const m of batch) {
							try {
								ws.send(m);
								drained = true;
							} catch {
								this.socketQueues.delete(ws);
								break;
							}
						}
					}
					pending += entry.queue.length;
				}
				if (pending === 0) {
					// Nothing left anywhere (or everything waiting on readyAt): if
					// any queue is still holdback-delayed, wait it out; else done.
					let waiting = false;
					for (const [, entry] of this.socketQueues) {
						if (entry.queue.length > 0 && Date.now() < entry.readyAt)
							waiting = true;
					}
					if (!waiting) break;
				}
				// Defensive cap: if frames are queued but nothing is actually being
				// delivered (e.g. a half-open socket whose send doesn't throw), don't
				// poll forever — that would pin the DO awake and block hibernation.
				// Give up after a burst with no successful send.
				stalled = drained ? 0 : stalled + 1;
				if (stalled >= 250) {
					for (const [ws, entry] of this.socketQueues) {
						if (entry.queue.length > 0) this.socketQueues.delete(ws);
					}
					break;
				}
				await new Promise((r) => setTimeout(r, 10));
			}
		} finally {
			this.pacing = false;
		}
		// Generation ended and all frames are out: close every socket so no
		// stale connections linger. Clients re-attach as fresh listeners.
		if (this.closeAfterDrain) {
			this.closeAfterDrain = false;
			for (const s of this.state.getWebSockets()) {
				try {
					s.close(1000, "Generation finished");
				} catch {}
			}
			this.socketQueues.clear();
		}
	}

	/** Push an SSE frame to all live /stream connections. */
	private pushSse(frame: string) {
		for (const c of this.sseControllers) {
			try {
				c.enqueue(frame);
			} catch {
				this.sseControllers.delete(c);
			}
		}
	}

	/** End all live /stream connections with the [DONE] sentinel. */
	private closeSse() {
		for (const c of this.sseControllers) {
			try {
				c.enqueue("data: [DONE]\n\n");
				c.close();
			} catch {}
		}
		this.sseControllers.clear();
	}

	private async appendChunk(chunk: unknown) {
		this.broadcast({ type: "chat:chunk", chunk });
		this.pushSse(`data: ${JSON.stringify(chunk)}\n\n`);
		const chunks =
			(await this.state.storage.get<unknown[]>(STORAGE_CHUNKS)) ?? [];
		chunks.push(chunk);
		await this.state.storage.put(STORAGE_CHUNKS, chunks);
	}

	// ── Request handlers ───────────────────────────────────────────────────

	/**
	 * Starts the generation for this thread. Returns 202 only after status is
	 * persisted as running, so a client connecting right after the response
	 * always finds a live stream. A concurrent /start is rejected with 409.
	 */
	private async handleStart(request: Request): Promise<Response> {
		let body: Record<string, unknown>;
		try {
			body = (await request.json()) as Record<string, unknown>;
		} catch {
			return new Response(JSON.stringify({ error: "Invalid JSON" }), {
				status: 400,
			});
		}

		const status = await this.state.storage.get<string>(STORAGE_STATUS);
		if (status === "running") {
			return new Response(
				JSON.stringify({ error: "Generation already running" }),
				{ status: 409 },
			);
		}

		// A new generation invalidates the previous one's teardown: the old
		// generation's `closeAfterDrain` flag may still be pending in the pacer
		// (queues draining), and if it fires after this generation's sockets
		// attach, it would close them mid-stream. Starting a generation means
		// sockets live — cancel the pending teardown.
		this.closeAfterDrain = false;

		const threadId = (body.threadId as string) ?? null;
		if (!threadId) {
			return new Response(JSON.stringify({ error: "Missing threadId" }), {
				status: 400,
			});
		}

		const session = await getSession(request.headers);
		const userId = session?.user?.id ?? null;
		if (userId) await this.state.storage.put(STORAGE_USER_ID, userId);
		await this.state.storage.put(STORAGE_THREAD_ID, threadId);

		// Reset the turn and mark running BEFORE returning.
		await this.state.storage.put(STORAGE_CHUNKS, []);
		await this.state.storage.put(STORAGE_STATUS, "running");

		// Build a synthetic Request identical to the original POST /api/chat so
		// prepareChatRequest can be reused without modification. Headers carry
		// the session cookie for auth.
		const synthetic = new Request("https://chat-generate.internal/api/chat", {
			method: "POST",
			headers: request.headers,
			body: JSON.stringify(body),
		});

		const generationPromise = this.runGeneration(synthetic, threadId);
		this.state.waitUntil(generationPromise);

		return new Response(JSON.stringify({ ok: true }), {
			status: 202,
			headers: { "Content-Type": "application/json" },
		});
	}

	/**
	 * POST /start-scheduled — headless turn for a scheduled run (no browser
	 * session, no WebSocket). Body: { userId, threadId, agentId, action, inputs,
	 * model? }. The userId is trusted from the internal-only header because this
	 * route is reachable only by internal subrequest, not from the internet.
	 * The run uses the same pipeline (prepare → tools → billing → streamText →
	 * persist) via runGeneration. No socket is attached, so approval-gated tool
	 * writes auto-decline (elicitContext is undefined for headless).
	 */
	private async handleStartScheduled(request: Request): Promise<Response> {
		let body: {
			userId?: string;
			threadId?: string;
			agentId?: string;
			action?: unknown;
			inputs?: Record<string, unknown>;
			model?: string;
			title?: string;
			isNew?: boolean;
		};
		try {
			body = (await request.json()) as typeof body;
		} catch {
			return new Response(JSON.stringify({ error: "Invalid JSON" }), {
				status: 400,
			});
		}

		const userId = body.userId;
		const threadId = body.threadId;
		const agentId = body.agentId;
		if (!userId || !threadId) {
			return new Response(
				JSON.stringify({ error: "Missing userId or threadId" }),
				{ status: 400 },
			);
		}

		const status = await this.state.storage.get<string>(STORAGE_STATUS);
		if (status === "running") {
			return new Response(
				JSON.stringify({ error: "Generation already running" }),
				{ status: 409 },
			);
		}
		this.closeAfterDrain = false;

		await this.state.storage.put(STORAGE_USER_ID, userId);
		await this.state.storage.put(STORAGE_THREAD_ID, threadId);
		await this.state.storage.put(STORAGE_CHUNKS, []);
		await this.state.storage.put(STORAGE_STATUS, "running");

		// Build a synthetic request identical to a normal chat turn but carrying
		// the trusted internal userId header instead of a session cookie.
		const synthetic = new Request("https://chat-generate.internal/api/chat", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				[INTERNAL_USER_ID_HEADER]: userId,
			},
			body: JSON.stringify({
				message: {
					role: "user",
					content: buildScheduledPrompt(agentId, body.action, body.inputs),
				},
				threadId,
				modeId: agentId,
				modelSlug: body.model,
				title: body.title ?? "Scheduled run",
				isNew: body.isNew ?? true,
				// A scheduled run has no composer, so it carries its own sources.
				// Hardcoding [] left every schedule with only datetime+weather, so
				// a research prompt correctly answered "I have no web search" —
				// the model was right, the tool set was wrong.
				//
				// `web` gives web_search + retrieve. Memory tools (add_memory,
				// delete_memory) are added automatically for an authenticated user
				// by getToolsForSources, so they need no entry here.
				sources: scheduledSources(body.action),
				// Switches the agent to its unattended persona. Honoured only when the
				// internal userId header is present (see prepare-request).
				isScheduled: true,
			}),
		});

		// Headless: await the generation to completion and return its outcome so
		// the queue consumer can settle the flat 1-credit surcharge + hold/fail.
		const outcome = await this.runGeneration(synthetic, threadId);

		return new Response(JSON.stringify({ ok: true, status: outcome }), {
			status: 200,
			headers: { "Content-Type": "application/json" },
		});
	}

	private async handleStop(_request: Request): Promise<Response> {
		this.abortController?.abort();
		await this.state.storage.put(STORAGE_STATUS, "stopped");
		// Broadcast the stop FIRST — every connected client (all tabs, all
		// devices) must stop rendering immediately instead of waiting for the
		// stream reader to unwind. Also tear down SSE so a resume connection
		// doesn't keep the old stream alive.
		this.broadcast({ type: "chat:done" } as ChatSocketPayload);
		this.closeSse();
		this.closeAfterDrain = true;
		return new Response(JSON.stringify({ success: true }), {
			status: 200,
			headers: { "Content-Type": "application/json" },
		});
	}

	/**
	 * GET /stream — HTTP SSE resume endpoint (siora-chat parity).
	 * Replays all buffered chunks from frame 0, then follows the live
	 * generation until done. 204 when nothing is buffered to resume.
	 */
	private async handleStream(request: Request): Promise<Response> {
		const storedUserId =
			(await this.state.storage.get<string>(STORAGE_USER_ID)) ?? null;
		if (storedUserId) {
			const session = await getSession(request.headers);
			if (session?.user?.id !== storedUserId) {
				return new Response("Unauthorized", { status: 403 });
			}
		}

		const status = await this.state.storage.get<string>(STORAGE_STATUS);
		const chunks =
			(await this.state.storage.get<unknown[]>(STORAGE_CHUNKS)) ?? [];
		console.log("[do:stream] get", { status, chunkCount: chunks.length });

		if (chunks.length === 0) {
			return new Response(null, { status: 204 });
		}

		const sseControllers = this.sseControllers;
		const running = status === "running";
		let currentController: ReadableStreamDefaultController<string> | null =
			null;

		const stream = new ReadableStream<string>({
			start(controller) {
				currentController = controller;
				for (const chunk of chunks) {
					try {
						controller.enqueue(`data: ${JSON.stringify(chunk)}\n\n`);
					} catch {
						return;
					}
				}
				if (!running) {
					controller.enqueue("data: [DONE]\n\n");
					controller.close();
					return;
				}
				sseControllers.add(controller);
			},
			cancel(reason) {
				console.log("[do:stream] cancel", { reason: String(reason) });
				if (currentController) sseControllers.delete(currentController);
			},
		});

		return new Response(stream.pipeThrough(new TextEncoderStream()), {
			headers: SSE_HEADERS,
		});
	}

	// ── Core generation loop ────────────────────────────────────────────────

	private async runGeneration(syntheticRequest: Request, threadId: string) {
		let closeMcpClients: (() => Promise<void>) | null = null;
		let closeSandbox: (() => Promise<void>) | null = null;
		let billing: RequestBilling | null = null;
		// Work the stream must not wait for, but the DO must stay alive for
		// (the title rename). Awaited in this method's `finally`.
		const background: Promise<unknown>[] = [];
		this.activeThreadId = threadId;
		// Bridge MCP elicitation/approval requests to the browser over the WS.
		registerElicitationChannel(
			threadId,
			(id, request) => {
				this.broadcast({
					type: "chat:elicitation",
					data: { id, request },
				} as ChatSocketPayload);
			},
			(id) => {
				this.broadcast({
					type: "chat:elicitation-close",
					data: { id },
				} as ChatSocketPayload);
			},
		);
		try {
			const prepared = await prepareChatRequest(syntheticRequest);
			if ("error" in prepared) {
				this.broadcast({
					type: "chat:error",
					error: "Failed to prepare request",
				});
				await this.state.storage.put(STORAGE_STATUS, "error");
				return;
			}

			const {
				startTime,
				message,
				clientMessages,
				isNew,
				title,
				modeId,
				model,
				languageModel,
				councilMembers,
				reasoning,
				userId,
				previousDbMessagesRaw,
				tools,
				toolsContext,
				mcpConnectors,
				portrait,
			} = prepared;
			closeMcpClients = prepared.closeMcpClients;
			closeSandbox = prepared.closeSandbox;

			// Billing gate: decide ONCE per request whether it runs on the free
			// daily allowance or is billed per-step. Guests resolve to null (never
			// billed — governed by the IP rate-limiter).
			//
			// A BYOK request also resolves to null: the user's own provider key
			// pays for the tokens, so Siora has no cost to recover and must not
			// reserve, settle, or consume free-request allowance. This is the
			// whole point of TICKET-078.
			//
			// Assigns the function-scoped `billing` (declared above) — NOT a new
			// const. Shadowing it here left the outer var null, so the `finally`
			// below never ran `settleAll()` and stranded reserves were never
			// refunded on abort/error (TICKET-041 / ask.md A-3).
			billing = prepared.byok
				? null
				: await RequestBilling.forRequest({
						userId,
						threadId,
						model,
						// Guests resolve to null above, so the tier lookup is signed-in only.
						planTier: userId ? await getUserTier(userId) : "free",
					});
			log.info("billing gate", {
				threadId,
				userId,
				byok: prepared.byok,
				free: billing?.isFree ?? "guest",
			});

			const sources = prepared.body.sources ?? [];
			// Mode-aware system prompt: sealed modes (chess/movie) get their own
			// persona (no MCP); the main mode uses the standard prompt with any
			// connected MCP connectors. The portrait rides on `UserContext` so both
			// paths get it (TICKET-055).
			const userContext = { portrait };
			const modePrompt = buildModeSystemPrompt(modeId, {
				sources,
				user: userContext,
			});
			const basePrompt =
				modePrompt && !modeAllowsMcp(modeId)
					? modePrompt
					: buildSystemPrompt(sources, userContext, mcpConnectors);
			// Unattended runs get the agent's scheduled shape appended: no closing
			// question, fixed sections (TICKET-067). Empty for agents that declare
			// none, so an interactive-only agent keeps its chat voice.
			const scheduledSection = prepared.isScheduled
				? scheduledPersonaSection(modeId ?? DEFAULT_MODE_ID)
				: "";
			const systemPrompt = scheduledSection
				? `${basePrompt}\n\n${scheduledSection}`
				: basePrompt;

			const {
				fullMessages,
				saveDbPromise,
				titlePromise,
				isFirstPersistedMessage,
			} = prepareConversation({
				userId,
				threadId,
				isNew,
				title,
				modeId,
				modelSlug: model.value,
				// Frozen onto the thread row at creation. `prepared.body.sources`
				// is what the composer sent, already filtered by admission.
				sources: prepared.body.sources ?? [],
				message,
				clientMessages,
				previousDbMessagesRaw,
			});

			// Persist thread + user message BEFORE streaming. This guarantees a
			// reload mid-generation sees the user message in the thread (so the
			// client's "last message is user" resume heuristic fires), instead of a
			// race where the background save hasn't landed yet.
			if (saveDbPromise) {
				await saveDbPromise.catch((err) => {
					console.error("[do:chat] failed to save user message / thread:", err);
				});
			}

			const formattedMessages = formatMessagesForModel(fullMessages, {
				imageParts: model.capabilities.vision,
				fileParts: model.capabilities.filePart,
			});

			this.abortController = new AbortController();
			// Stop/abort must tear down the elicitation channel immediately so any
			// pending approval/form/url is auto-declined instead of waiting out its
			// full timeout. Idempotent with the finally block's cleanup.
			this.abortController.signal.addEventListener(
				"abort",
				() => unregisterElicitationChannel(threadId),
				{ once: true },
			);

			const {
				convertToModelMessages,
				createUIMessageStream,
				generateText,
				pruneMessages,
				streamText,
				toUIMessageStream,
			} = await import("ai");

			const modelMessages = pruneMessages({
				messages: await convertToModelMessages(formattedMessages),
				reasoning: "before-last-message",
				toolCalls: "before-last-10-messages",
				emptyMessages: "remove",
			});

			const genState = createGenerationState();

			// Steps forced by an injected background-task result, exempt from the
			// step budget (see `stopWhen` below).
			let injectedSteps = 0;
			// Counted here rather than read from `result.steps`, which is a promise
			// and cannot be awaited inside the synchronous metadata callback.
			let completedSteps = 0;

			// Shared id for both the streamed assistant message and the DB row — if
			// they diverge, the replayed message and the persisted one duplicate.
			const assistantMsgId = crypto.randomUUID();

			// Council results, filled by the member round below and read by
			// `onEnd` when it persists. Declared here because the callbacks are
			// built before the members run.
			const councilResult: CouncilPersist = { members: [], dropped: [] };

			// Work the stream must not wait for, but the DO must stay alive for
			// (the title rename). Awaited in this method's `finally`.
			const callbacks = buildModelCallbacks({
				state: genState,
				modelValue: model.value,
				threadId,
				userId,
				startTime,
				assistantMsgId,
				modeId,
				council: councilResult,
				isFirstPersistedMessage,
				getSaveDbPromise: () => saveDbPromise,
				titlePromise,
				deferBackground: (fn) => {
					background.push(
						fn().catch((err: unknown) =>
							console.error("[do:chat] background task error:", err),
						),
					);
				},
				tools: tools as Record<string, any>,
			});

			// ── Model Council ──────────────────────────────────────────────
			// Members answer the SAME question independently, in parallel, with
			// no tools. The synthesizer (the request's own model) then writes one
			// answer from their replies. Billing reserves and settles per member
			// model, so each answer is charged at its own price — not the
			// synthesizer's.
			//
			// The answers are collected in a holder declared BEFORE the callbacks
			// below: `onEnd` reads it when it persists, which happens after the
			// member round, but the callbacks object is built before it runs.
			let synthesisPrompt = systemPrompt;
			const councilMemberAnswers: CouncilMember[] = [];
			const councilDropped: string[] = [];
			if (councilMembers.length > 0) {
				const settled = await Promise.allSettled(
					councilMembers.map(async ({ model: memberModel, languageModel: memberLm }) => {
						try {
							await billing?.reserveStep(
								modelMessages as any,
								memberModel,
							);
						} catch (err) {
							// Can't afford this member — drop it, keep the council.
							console.error("[do:chat] council reserve failed", err);
							throw err;
						}
						const out = await generateText({
							model: memberLm,
							messages: modelMessages,
							// Members get their own prompt, not the chat system prompt:
							// it advertises tools they do not have (a member would
							// announce a search and then stop) and invites questions
							// nobody will answer.
							instructions: buildCouncilMemberPrompt(),
							temperature: memberModel.defaults.temperature,
							maxOutputTokens: memberModel.defaults.maxTokens,
							abortSignal: this.abortController?.signal,
						});
						await billing?.settleStep(
							{
								inputTokens: out.usage?.inputTokens ?? 0,
								cacheReadTokens:
									(out.usage?.inputTokenDetails as { cacheReadTokens?: number } | undefined)
										?.cacheReadTokens ?? 0,
								outputTokens: out.usage?.outputTokens ?? 0,
							},
							memberModel,
						);
						return {
							modelId: memberModel.value,
							label: memberModel.label,
							text: out.text,
						} satisfies CouncilMember;
					}),
				);

				settled.forEach((r, i) => {
					if (r.status === "fulfilled" && r.value.text.trim()) {
						councilMemberAnswers.push(r.value);
					} else {
						councilDropped.push(councilMembers[i].model.label);
					}
				});

				if (councilMemberAnswers.length === 0) {
					this.broadcast({
						type: "chat:error",
						error: "Every model in the council failed. Try again, or switch back to a single model.",
					});
					await this.state.storage.put(STORAGE_STATUS, "error");
					return;
				}

				// Hand the answers to the persister before the synthesis streams —
				// `onEnd` reads this holder, not the local arrays.
				councilResult.members = councilMemberAnswers;
				councilResult.dropped = councilDropped;

				synthesisPrompt = buildCouncilSynthesisPrompt(
					councilMemberAnswers,
					councilDropped,
				);
				this.broadcast({
					type: "chat:council",
					data: {
						members: councilMemberAnswers.map((m) => ({
							modelId: m.modelId,
							label: m.label,
						})),
						dropped: councilDropped,
					},
				} as ChatSocketPayload);
			}

			const result = streamText({
				model: languageModel,
				messages: modelMessages,
				instructions: synthesisPrompt,
				...(reasoning ? { reasoning: reasoning as any } : {}),
				temperature: model.defaults.temperature,
				maxOutputTokens: model.defaults.maxTokens,
				// Background-task results are injected between steps. A step forced by
				// an injected result is not the model choosing to keep going, so it is
				// exempt from the 20-step budget — otherwise a turn that would have
				// taken 18 steps dies at 22 for receiving a result it asked for.
				//
				// The exemption is bounded by the task limits (3 concurrent, 300s
				// each), not by this counter.
				stopWhen: (options: any) =>
					this.abortController?.signal.aborted
						? true
						: (options?.steps?.length ?? 0) - injectedSteps >=
							(modeMaxSteps(modeId) ?? MAX_STEPS),
				abortSignal: this.abortController.signal,
				prepareStep: async ({ messages }) => {
					const drained = await this.drainTaskInbox();
					if (drained.length === 0) return {};
					injectedSteps += drained.length;
					log.info("task results injected", {
						threadId,
						count: drained.length,
					});
					return {
						messages: [
							...messages,
							{
								role: "user" as const,
								content: [
									{ type: "text" as const, text: drained.join("\n\n---\n\n") },
								],
							},
						],
					};
				},
				...(Object.keys(tools).length > 0
					? { tools, toolsContext: toolsContext as any }
					: {}),
				onStepStart: async (event: any) => {
					if (!billing) return; // guest
					try {
						await billing.reserveStep(event?.messages ?? []);
					} catch (err) {
						if (err instanceof BillingInsufficientError) {
							// Can't afford the step — stop the generation and surface a
							// top-up error to the client.
							this.abortController?.abort();
							this.broadcast({
								type: "chat:error",
								error: `Insufficient credits: need ${err.required.toFixed(0)}, have ${err.balance.toFixed(0)}`,
							});
						} else {
							console.error("[do:chat] reserveStep error:", err);
						}
					}
				},
				onStepFinish: async (event: any) => {
					completedSteps++;
					if (!billing) return; // guest
					try {
						const usage = event?.usage ?? {};
						await billing.settleStep({
							inputTokens: usage.inputTokens ?? 0,
							cacheReadTokens:
								usage.inputTokenDetails?.cacheReadTokens ??
								usage.cacheReadTokens ??
								0,
							outputTokens: usage.outputTokens ?? 0,
						});
						// Billing runs against numbers, not guesses. This line is the
						// only way to tell a genuinely free request from a settle that
						// silently failed and left the ledger at zero.
						log.info("settle", {
							threadId,
							model: model.value,
							tier: model.tier,
							free: billing.isFree,
							inputTokens: usage.inputTokens ?? 0,
							outputTokens: usage.outputTokens ?? 0,
							netSpend: billing.netSpend,
						});
					} catch (err) {
						console.error("[do:chat] settleStep error:", err);
					}
				},
				...callbacks,
			});

			log.info("generation started", { threadId, model: model.value });

			const uiStream = createUIMessageStream({
				execute: async ({ writer }) => {
					writer.merge(
						toUIMessageStream({
							stream: result.stream,
							generateMessageId: () => assistantMsgId,
							messageMetadata: ({ part }) => {
								if (part.type !== "finish") return undefined;
								const u = part.totalUsage as
									| {
											inputTokens?: number | { total?: number; noCache?: number; cacheRead?: number; cacheWrite?: number };
											outputTokens?: number | { total?: number; text?: number; reasoning?: number };
									  }
									| undefined;

								// The SDK reports either a plain number or a breakdown,
								// depending on the provider. Normalise both so the client
								// never has to know which shape it got.
								const inNum = typeof u?.inputTokens === "number" ? u.inputTokens : undefined;
								const outNum = typeof u?.outputTokens === "number" ? u.outputTokens : undefined;
								const inObj = typeof u?.inputTokens === "object" ? u.inputTokens : undefined;
								const outObj = typeof u?.outputTokens === "object" ? u.outputTokens : undefined;

								const input = inObj?.total ?? inNum ?? 0;
								const cacheRead = inObj?.cacheRead ?? 0;
								const cacheWrite = inObj?.cacheWrite ?? 0;
								const output = outObj?.total ?? outNum ?? 0;
								const reasoningTokens = outObj?.reasoning ?? 0;

								return {
									model: model.value,
									// The name, provider and real model id travel WITH the
									// message, captured when the request runs. A BYOK slug is
									// not in the static catalog, so resolving it later would
									// mean an extra request per message — and it would break
									// for a model the user later deleted.
									modelLabel: model.label,
									modelProvider: model.provider,
									modelId:
										(model as SioraModel & { modelId?: string }).modelId ?? model.value,
									byok: prepared.byok === true,
									usage: {
										// Kept under the old names too, so anything already
										// reading promptTokens keeps working.
										promptTokens: input,
										completionTokens: output,
										totalTokens: input + output,
										inputTokens: input,
										outputTokens: output,
										// Fresh input is what the user actually paid full rate for.
										freshInputTokens: inObj?.noCache ?? Math.max(0, input - cacheRead),
										cacheReadTokens: cacheRead,
										cacheWriteTokens: cacheWrite,
										reasoningTokens,
									},
									// Credits for this reply, computed from the tokens above rather
									// than read from the billing object. `settleStep` runs in
									// `onStepFinish`, which has not necessarily completed when this
									// metadata is emitted — reading `netSpend` here returned 0 for
									// a request that was genuinely billed.
									//
									// Zero when nothing is charged: a guest, the free daily
									// allowance, or a BYOK model on the user's own key.
									cost:
										!billing || billing.isFree || prepared.byok
											? 0
											: creditsForStep(model.pricing, {
													inputTokens: input,
													cacheReadTokens: cacheRead,
													outputTokens: output,
												}),
									durationSec: (Date.now() - startTime) / 1000,
									// Everything else worth knowing about how the reply was made.
									steps: completedSteps,
									finishReason: part.finishReason,
									// Which side paid: 'byok' means the user's own key, 'free' the
									// daily allowance, 'credits' the balance, 'guest' nobody.
									billing: prepared.byok ? "byok" : billing ? (billing.isFree ? "free" : "credits") : "guest",
									status: 200,
								};
							},
						}).pipeThrough(
							new TransformStream({
								transform: (chunk: any, controller) => {
									controller.enqueue(chunk);
									if (chunk.type === "text-delta")
										genState.partialStepText += chunk.delta ?? "";
									else if (chunk.type === "reasoning-delta")
										genState.partialStepReasoning += chunk.delta ?? "";
									else if (chunk.type === "start-step") {
										genState.partialStepText = "";
										genState.partialStepReasoning = "";
									}
								},
							}),
						),
					);

					const generatedTitle = await Promise.race([
						titlePromise,
						new Promise<null>((resolve) =>
							setTimeout(() => resolve(null), 2000),
						),
						new Promise<null>((resolve) => {
							if (this.abortController?.signal.aborted) {
								resolve(null);
								return;
							}
							this.abortController?.signal.addEventListener(
								"abort",
								() => resolve(null),
								{ once: true },
							);
						}),
					]);
					if (generatedTitle) {
						this.broadcast({
							type: "chat:title",
							title: generatedTitle,
						} as ChatSocketPayload);
						// Persist it too. The broadcast is display-only, so without this the
						// row keeps the client's raw prompt (or "New Chat") and the sidebar
						// reverts to it on the next reload — the header would show the AI
						// title while the sidebar showed the prompt.
						if (threadId && userId) {
							try {
								const { renameThread } = await import("#/lib/db/threads.ts");
								await renameThread(userId, threadId, generatedTitle);
							} catch (err) {
								log.error("title persist failed", err);
							}
						}
					}
				},
			});

			const reader = uiStream.getReader();
			try {
				while (true) {
					const { done, value } = await reader.read();
					if (done || !value) break;
					await this.appendChunk(value);
				}
			} catch (err) {
				log.error("stream read error", err);
				await this.state.storage.put(STORAGE_STATUS, "error");
				this.broadcast({
					type: "chat:error",
					error: "Stream error",
				} as ChatSocketPayload);
				this.closeSse();
				this.closeAfterDrain = true;
				return;
			} finally {
				reader.releaseLock();
			}

			const wasAborted = this.abortController?.signal.aborted ?? false;
			const finalStatus = wasAborted ? "stopped" : "done";
			await this.state.storage.put(STORAGE_STATUS, finalStatus);

			this.broadcast({ type: "chat:done" } as ChatSocketPayload);
			this.broadcast({ type: "chat:ready" } as ChatSocketPayload);
			this.closeSse();
			this.closeAfterDrain = true;

			log.info("generation finished", { threadId, status: finalStatus });
			return finalStatus;
		} catch (err) {
			log.error("generation failed", err);
			await this.state.storage.put(STORAGE_STATUS, "error");
			this.broadcast({
				type: "chat:error",
				error: "Generation failed",
			} as ChatSocketPayload);
			this.closeSse();
			this.closeAfterDrain = true;
			return "error";
		} finally {
			// Deferred work (the title rename): must land before `runGeneration`
			// resolves, or the DO can be evicted mid-write.
			if (background.length > 0) await Promise.allSettled(background);
			// Billing: refund any reservations that never settled (a step aborted or
			// errored mid-flight, insufficient credits on a later step, stop/abort).
			// Runs on every exit path so stranded reserves can't leak on the balance.
			if (billing !== null) {
				await billing.settleAll().catch((err: unknown) => {
					console.error("[do:chat] settleAll error:", err);
				});
			}
			// Storage reset: a settled thread lives in the DB (Neon) — the DO is
			// scratch space for the in-flight generation only. Zeroing its storage
			// here keeps DO storage flat across any number of threads. Mid-
			// generation reloads are unaffected (this runs only after settle, and
			// a client that missed the reply is covered by the empty-replay
			// fallback → thread reload from the DB).
			await this.state.storage.deleteAll().catch(() => {});
			unregisterElicitationChannel(threadId);
			this.activeThreadId = null;
			if (closeMcpClients) {
				await closeMcpClients().catch((err) =>
					log.warn("failed to close MCP clients", err),
				);
			}
			if (closeSandbox) {
				await closeSandbox().catch((err) =>
					log.warn("failed to close sandbox session", err),
				);
			}
		}
	}
}
