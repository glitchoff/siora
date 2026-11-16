/**
 * Sandbox session — thin DO-RPC wrapper over the container DO.
 *
 * Replaces siora-chat's 202-line WebSocket client. The container DO is keyed by
 * threadId and reached through the SANDBOX binding, so there is no cross-origin
 * WebSocket, no requestId multiplexer, no reconnect/backoff, and no
 * SANDBOX_WORKER_URL. Each call is a direct RPC to the stub.
 *
 * **The session owns its own readiness.** Every RPC awaits a private `ready`
 * promise, so callers never think about mounting. This used to be a
 * `ensureInit(session)` helper — duplicated in `code-tools.ts` and
 * `agent-setup.ts`, each with its own module-scoped `WeakMap`, so a session
 * shared by both modules mounted twice. Worse, the cached promise was never
 * cleared on rejection: one failed mount poisoned that session for the rest of
 * the turn, and every later tool call failed with the same stale error. Both
 * copies are gone; a rejection here clears the promise so the next call retries.
 */
import { getBindings } from "#/lib/bindings";
import type { SandboxRpcResult } from "./cf-sandbox";

export class SandboxSession {
	/** In-flight or settled init. Cleared on failure so a retry actually retries. */
	private ready: Promise<void> | null = null;

	constructor(
		private readonly userId: string,
		private readonly threadId: string,
	) {}

	private async stub(): Promise<SandboxRpcStub> {
		const env = await getBindings();
		const ns = env.SANDBOX as DurableObjectNamespace | undefined;
		if (!ns) throw new Error("SANDBOX binding not configured");
		const id = ns.idFromName(this.threadId);
		return ns.get(id) as unknown as SandboxRpcStub;
	}

	/**
	 * Mount once per session. Idempotent on the DO side too, so a second call
	 * after a container restart is cheap rather than wrong.
	 */
	private async ensure(): Promise<void> {
		if (this.ready === null) {
			this.ready = this.init()
				.then((result) => {
					if (result.error) throw new Error(String(result.error));
				})
				.catch((err: unknown) => {
					// Never cache a rejection: a transient mount failure must not
					// doom every later call in this turn.
					this.ready = null;
					throw err;
				});
		}
		await this.ready;
	}

	async init(): Promise<SandboxRpcResult> {
		void import("#/lib/services/feature-usage").then(({ recordFeatureUse }) =>
			recordFeatureUse(this.userId, "sandbox_session"),
		);
		return (await this.stub()).init({
			userId: this.userId,
			threadId: this.threadId,
		});
	}

	async bash(command: string): Promise<SandboxRpcResult> {
		await this.ensure();
		return (await this.stub()).bash({ command });
	}

	async createFile(path: string, content: string): Promise<SandboxRpcResult> {
		await this.ensure();
		return (await this.stub()).createFile({ path, content });
	}

	async strReplace(
		path: string,
		target: string,
		replacement: string,
	): Promise<SandboxRpcResult> {
		await this.ensure();
		return (await this.stub()).strReplace({ path, target, replacement });
	}

	async view(
		path: string,
		startLine?: number,
		endLine?: number,
	): Promise<SandboxRpcResult> {
		await this.ensure();
		return (await this.stub()).view({ path, startLine, endLine });
	}

	async presentFiles(path: string): Promise<SandboxRpcResult> {
		await this.ensure();
		return (await this.stub()).presentFiles({
			path,
			userId: this.userId,
			threadId: this.threadId,
		});
	}

	async loadSkill(skillId: string): Promise<SandboxRpcResult> {
		await this.ensure();
		return (await this.stub()).loadSkill({ skillId });
	}

	async taskStart(
		command: string,
		opts: { label?: string; timeoutSec?: number } = {},
	): Promise<SandboxRpcResult> {
		await this.ensure();
		return (await this.stub()).taskStart({
			command,
			label: opts.label,
			timeoutSec: opts.timeoutSec,
			userId: this.userId,
			threadId: this.threadId,
		});
	}

	async taskStatus(
		taskId: string,
		tailLines?: number,
	): Promise<SandboxRpcResult> {
		return (await this.stub()).taskStatus({ taskId, tailLines });
	}

	async taskCancel(taskId: string): Promise<SandboxRpcResult> {
		return (await this.stub()).taskCancel({ taskId, userId: this.userId });
	}

	async taskList(): Promise<SandboxRpcResult> {
		return (await this.stub()).taskList();
	}

	/** Nothing to close for DO-RPC — kept for API parity with the old client. */
	async close(): Promise<void> {
		return;
	}
}

export type SandboxRpcStub = {
	init: (p: { userId: string; threadId: string }) => Promise<SandboxRpcResult>;
	bash: (p: { command: string }) => Promise<SandboxRpcResult>;
	createFile: (p: {
		path: string;
		content: string;
	}) => Promise<SandboxRpcResult>;
	strReplace: (p: {
		path: string;
		target: string;
		replacement: string;
	}) => Promise<SandboxRpcResult>;
	view: (p: {
		path: string;
		startLine?: number;
		endLine?: number;
	}) => Promise<SandboxRpcResult>;
	presentFiles: (p: {
		path: string;
		userId: string;
		threadId: string;
	}) => Promise<SandboxRpcResult>;
	loadSkill: (p: { skillId: string }) => Promise<SandboxRpcResult>;
	taskStart: (p: {
		command: string;
		label?: string;
		timeoutSec?: number;
		userId: string;
		threadId: string;
	}) => Promise<SandboxRpcResult>;
	taskStatus: (p: {
		taskId: string;
		tailLines?: number;
	}) => Promise<SandboxRpcResult>;
	taskCancel: (p: {
		taskId: string;
		userId: string;
	}) => Promise<SandboxRpcResult>;
	taskList: (p?: Record<string, never>) => Promise<SandboxRpcResult>;
};
