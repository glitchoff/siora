/**
 * Elicitation broker for MCP servers (DO / WebSocket model).
 *
 * When an MCP tool call comes back as a server-initiated `elicitation/create`
 * request, the client's `onElicitationRequest` handler is invoked. That
 * handler must get the human user in the browser to answer. This module is
 * that bridge, shaped for a Durable-Object-per-thread generation:
 *
 * - The DO registers a "channel" per thread that pushes `chat:elicitation`
 *   frames to the browser over the existing WebSocket (no Redis, no
 *   cross-instance broadcast — a thread lives on exactly one DO).
 * - The handler stores a pending promise keyed by id and emits the request
 *   through the channel.
 * - The browser answers via a `chat:elicitation-response` WebSocket frame,
 *   which the DO routes back here via `submitElicitationResponse`. The MCP
 *   client then sends the result to the server and the flow completes.
 *
 * Any pending elicitation that never gets an answer (client disconnected,
 * generation aborted) is auto-cancelled so tool execution can't hang.
 */
import type { ElicitationRequest, ElicitResult } from "@ai-sdk/mcp";
import { createLogger } from "#/lib/logger";

const log = createLogger("mcp", "elicitation");

export interface ElicitationContext {
	streamId: string;
	userId: string | null;
}

interface PendingElicitation {
	id: string;
	streamId: string;
	userId: string | null;
	request: ElicitationRequest;
	timer: ReturnType<typeof setTimeout>;
	resolve: (result: ElicitResult) => void;
	reject: (err: unknown) => void;
}

/** streamId → pending elicitations (id → entry). */
const pendingByStream = new Map<string, Map<string, PendingElicitation>>();
/** streamId → callback that pushes a request to the browser. */
const channels = new Map<
	string,
	(id: string, request: ElicitationRequest) => void
>();
/** streamId → callback that tells the browser a pending elicitation was cancelled (timeout/teardown). */
const cancelChannels = new Map<string, (id: string) => void>();
/** streamId → set of URL-mode `elicitationId`s the user already consented to. */
const consentedUrlByStream = new Map<string, Set<string>>();

const FORM_TIMEOUT_MS = 30_000;
const URL_TIMEOUT_MS = 5 * 60_000;

interface UrlParams {
	mode: "url";
	url: string;
	elicitationId: string;
	message: string;
}

function isUrlParams(params: unknown): params is UrlParams {
	return (
		!!params &&
		typeof params === "object" &&
		"mode" in params &&
		(params as { mode?: unknown }).mode === "url" &&
		"elicitationId" in params &&
		typeof (params as { elicitationId?: unknown }).elicitationId === "string"
	);
}

function declineAllForStream(streamId: string) {
	const map = pendingByStream.get(streamId);
	if (!map) return;
	for (const entry of map.values()) {
		clearTimeout(entry.timer);
		entry.resolve({ action: "decline" });
		notifyCancelled(streamId, entry.id);
	}
	pendingByStream.delete(streamId);
	consentedUrlByStream.delete(streamId);
}

/** Tells the browser a pending elicitation no longer needs an answer. */
function notifyCancelled(streamId: string, id: string) {
	const cancel = cancelChannels.get(streamId);
	if (cancel) {
		try {
			cancel(id);
		} catch {
			// Browser may be gone — the server-side resolution is what matters.
		}
	}
}

/** Wires the browser channel for a generation. Called from the DO. */
export function registerElicitationChannel(
	streamId: string,
	channel: (id: string, request: ElicitationRequest) => void,
	cancelChannel?: (id: string) => void,
) {
	channels.set(streamId, channel);
	if (cancelChannel) cancelChannels.set(streamId, cancelChannel);
}

/** Tears down the channel and auto-declines anything still pending. */
export function unregisterElicitationChannel(streamId: string) {
	channels.delete(streamId);
	cancelChannels.delete(streamId);
	declineAllForStream(streamId);
}

/** Returns the still-pending elicitations for a stream, for replay on resume. */
export function listPendingElicitations(
	streamId: string,
): { id: string; request: ElicitationRequest }[] {
	const map = pendingByStream.get(streamId);
	if (!map) return [];
	return [...map.values()].map((entry) => ({
		id: entry.id,
		request: entry.request,
	}));
}

/**
 * Core elicitation: stores a pending entry and emits the request to the
 * browser channel. Resolves when the browser answers or the timeout fires.
 */
function elicit(
	streamId: string,
	userId: string | null,
	request: ElicitationRequest,
): Promise<ElicitResult> {
	const channel = channels.get(streamId);
	if (!channel) {
		log.warn("[elicitation] no channel for stream=%s — declining", streamId);
		return Promise.resolve({ action: "decline" });
	}

	const id = crypto.randomUUID();
	const isUrl = isUrlParams(request.params);
	const timeout = isUrl ? URL_TIMEOUT_MS : FORM_TIMEOUT_MS;

	let map = pendingByStream.get(streamId);
	if (!map) {
		map = new Map();
		pendingByStream.set(streamId, map);
	}

	return new Promise<ElicitResult>((resolve, reject) => {
		const entry: PendingElicitation = {
			id,
			streamId,
			userId,
			request,
			timer: setTimeout(() => {
				if (map?.delete(id)) {
					notifyCancelled(streamId, id);
					resolve({ action: "cancel" });
				}
			}, timeout),
			resolve,
			reject,
		};
		map?.set(id, entry);
		log.info(
			"[elicitation] request stream=%s id=%s mode=%s message=%s",
			streamId,
			id,
			isUrl ? "url" : "form",
			truncate((request.params as { message?: unknown } | undefined)?.message),
		);
		channel(id, request);
	});
}

/** Helper used by the MCP client's `onElicitationRequest` handler. */
export function elicitInContext(
	request: ElicitationRequest,
	ctx: ElicitationContext,
): Promise<ElicitResult> {
	if (!ctx) {
		log.warn("[elicitation] no context — declining");
		return Promise.resolve({ action: "decline" });
	}
	const params = request.params;
	// URL mode: user already consented to this URL earlier in this generation —
	// don't re-ask on retry legs.
	if (isUrlParams(params)) {
		const consented = consentedUrlByStream.get(ctx.streamId);
		if (consented?.has(params.elicitationId)) {
			return Promise.resolve({ action: "accept" });
		}
	}
	return elicit(ctx.streamId, ctx.userId, request);
}

/** Surfaces a URL-mode elicitation (legacy-era `UrlElicitationRequiredError` path). */
export function elicitUrl(
	streamId: string,
	urlParams: { url: string; elicitationId: string; message: string },
): Promise<{ action: "accept" | "decline" | "cancel" }> {
	const request = {
		method: "elicitation/create",
		params: { mode: "url", ...urlParams },
	} as unknown as ElicitationRequest;
	return elicit(streamId, null, request).then((r) => ({ action: r.action }));
}

export interface ApprovalToolInfo {
	serverName: string;
	toolName: string;
	args: Record<string, unknown>;
}

/**
 * Asks the user to approve an MCP tool call that has no stored policy.
 * The dialog renders three choices: allow once / allow always / deny.
 * "allow always" is persisted by the caller as a DB policy.
 */
export function elicitApproval(
	streamId: string,
	userId: string | null,
	tool: ApprovalToolInfo,
): Promise<{
	action: "accept" | "decline" | "cancel";
	decision?: "allow-once" | "allow-always";
}> {
	const request = {
		method: "elicitation/create",
		params: {
			mode: "form",
			approval: true,
			message: `Approve the tool call "${tool.toolName}" on MCP connector "${tool.serverName}"?`,
			tool,
		},
	} as unknown as ElicitationRequest;
	return elicit(streamId, userId, request).then((r) => ({
		action: r.action,
		decision:
			r.action === "accept"
				? (r.content?.decision as "allow-once" | "allow-always" | undefined)
				: undefined,
	}));
}

/** Resolves a pending elicitation from a `chat:elicitation-response` frame. */
export function submitElicitationResponse(
	streamId: string,
	id: string,
	userId: string | null,
	result: ElicitResult,
): boolean {
	const map = pendingByStream.get(streamId);
	const entry = map?.get(id);
	if (!entry || !map) return false;
	if (entry.userId && entry.userId !== userId) return false;
	map.delete(id);
	clearTimeout(entry.timer);
	if (result.action === "accept" && isUrlParams(entry.request.params)) {
		let consented = consentedUrlByStream.get(streamId);
		if (!consented) {
			consented = new Set();
			consentedUrlByStream.set(streamId, consented);
		}
		consented.add(entry.request.params.elicitationId);
	}
	log.info(
		"[elicitation] response stream=%s id=%s action=%s",
		streamId,
		id,
		result.action,
	);
	entry.resolve(result);
	return true;
}

function truncate(value: unknown): string {
	if (typeof value !== "string") return String(value ?? "");
	return value.length > 80 ? `${value.slice(0, 80)}…` : value;
}
