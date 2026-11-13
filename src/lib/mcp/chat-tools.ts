/**
 * MCP tool execution in chat (TICKET-010) — lazy `load_mcp_tool` + injection.
 *
 * The AI SDK (v7) re-reads the live `tools` object on every step when
 * `activeTools` is not passed, so injecting real tools via `Object.assign`
 * makes them callable by the model on the next step. We therefore expose ONE
 * statically-registered proxy, `load_mcp_tool({ id })`, that lazily connects an
 * enabled server, builds its `mcp_<slug>_<tool>` tools via `toolsFromDefinitions`
 * and injects them into the shared map. Eagerly connecting every server at
 * request start would block the first token, so nothing connects until the
 * model asks.
 *
 * Elicitation & approval: MCP servers may send `elicitation/create` requests
 * (form fields, external URL consent) and any tool call that has no stored
 * policy asks the user (allow once / allow always / deny). Both are bridged to
 * the browser over the thread's WebSocket via `lib/mcp/elicitation`. Every
 * injected MCP tool's `execute` is wrapped in the policy gate so the stored
 * `mcp_tool_policies` row is honored before any call runs.
 *
 * MCP Apps: app-backed tools are the real per-tool registrations produced by
 * `toolsFromDefinitions`, which attach `metadata.app` so the SDK surfaces
 * `part.toolMetadata.app` on the tool part — what the React renderer reads.
 * For the wrapper we additionally stamp `__siora_mcp_app` (serverId, resourceUri)
 * onto the result's `structuredContent` so the existing `getMcpAppMeta` /
 * `ToolPartAppWrapper` path can resolve serverId for the proxy routes.
 */
import {
	createMCPClient,
	ElicitationRequestSchema,
	type ElicitResult,
	type MCPClient,
	mcpAppClientCapabilities,
	splitMCPAppTools,
} from "@ai-sdk/mcp";

/**
 * One entry from an MCP `tools/list` response.
 *
 * Written out rather than derived: `ListToolsResult["tools"]` is a record with
 * no string index signature, so both `["tools"][string]` and conditional-type
 * derivations collapse to `never`. These are the fields we actually read, and
 * `inputSchema` is `unknown` on purpose — it is JSON Schema, and the summariser
 * narrows it.
 */
type ToolDefinition = {
	name: string
	description?: string
	inputSchema?: unknown
};
import { type ToolSet } from "ai";
import { getMcpToolPolicy, upsertMcpToolPolicy } from "#/lib/db/mcp-policy.ts";
import { listUserMcpServers, type McpServerRow } from "#/lib/db/mcp-servers.ts";
import { createLogger } from "#/lib/logger";
import {
	type ElicitationContext,
	elicitApproval,
	elicitInContext,
} from "#/lib/mcp/elicitation.ts";
import { resolveAuthHeader } from "#/lib/mcp/oauth.ts";

const log = createLogger("mcp", "chat-tools");

export interface McpChatTools {
	tools: ToolSet;
	closeAll: () => Promise<void>;
	connectors: { id: string; name: string }[];
	/**
	 * Inspect one connector (or list all) and register its tools.
	 *
	 * **Request-scoped, deliberately.** The connect + `tools/list` result lives
	 * in the local `clients` / `built` maps for the lifetime of this one
	 * `buildMcpChatTools` call and is thrown away with it. No Durable Object, no
	 * module-level cache: a DO holding MCP clients across requests keeps the
	 * isolate awake and bills duration for a connection nobody is using, and a
	 * module cache would leak one user's connector session into another's.
	 *
	 * The cost of reconnecting per request is bounded and paid only by turns
	 * that actually touch MCP, because nothing connects until `inspect` runs.
	 */
	inspect: (id?: string, query?: string) => Promise<unknown>;
}

function toSafeSlug(value: string): string {
	return (
		value
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "")
			.slice(0, 24) || "server"
	);
}

/** Build a lazy per-request MCP client for one server. */
export async function getMcpClient(
	userId: string,
	server: McpServerRow,
	clients: Map<string, MCPClient>,
	elicitContext?: ElicitationContext,
	inflight: Map<string, Promise<MCPClient>> = new Map(),
): Promise<MCPClient> {
	const existing = clients.get(server.id);
	if (existing) return existing;

	// Join an in-flight connect instead of starting a second one.
	//
	// The model can call two tools from one server in the same step, and both
	// land here before either has finished connecting. Caching only the result
	// meant both missed, both connected, and the second `set` orphaned the
	// first client — a leaked connection per concurrent call, and later calls
	// in the same request talking to a different session than the one just
	// opened.
	//
	// The promise lives in its own map, not in `clients`: `closeAll` iterates
	// `clients` and calls `.close()` on every value, so a promise stored there
	// would be silently skipped (the error is caught) and its client leaked.
	const pendingInFlight = inflight.get(server.id);
	if (pendingInFlight) return pendingInFlight;

	const pending = (async () => {
		const auth =
			server.authType === "none"
				? null
				: await resolveAuthHeader(userId, server.id);
		const headers: Record<string, string> = {};
		if (auth) headers[auth.headerName] = auth.value;
		const client = await createMCPClient({
			transport: {
				type: server.transportType,
				url: server.url,
				// workerd fixes: bound fetch + 'error' redirect is invalid there.
				fetch: globalThis.fetch.bind(globalThis),
				redirect: "follow",
				...(Object.keys(headers).length > 0 ? { headers } : {}),
			},
			// Advertise MCP Apps support so the server exposes `ui://` resources, plus
			// elicitation so servers may request in-band form input or out-of-band URL
			// interactions mid-tool-call.
			capabilities: {
				...mcpAppClientCapabilities,
				elicitation: { form: {}, url: {} },
			},
		});
		// Fulfil `elicitation/create` requests by asking the human user in the
		// browser (see lib/mcp/elicitation.ts). The MCP SDK driver then sends the
		// user's response back to the server so it can continue the tool call.
		client.onElicitationRequest(ElicitationRequestSchema, (request) => {
			const ctx = elicitContext;
			if (!ctx) {
				log.warn("[chat-tools] elicitation request with no context — declining");
				return { action: "decline" } as ElicitResult;
			}
			return elicitInContext(request, ctx);
		});
		return client;
	})();

	inflight.set(server.id, pending);

	try {
		const client = await pending;
		clients.set(server.id, client);
		return client;
	} catch (err) {
		// A failed connect must not poison the cache: drop it so the next call
		// retries instead of awaiting a rejected promise forever.
		throw err;
	} finally {
		inflight.delete(server.id);
	}
}

/**
 * Policy gate for a single MCP tool call: honors the stored policy
 * (`always`/`deny`) or asks the user (allow once / allow always / deny). An
 * "allow always" choice is persisted as a DB policy.
 */
async function runWithApproval(
	server: McpServerRow,
	toolName: string,
	args: Record<string, unknown>,
	ctx: ElicitationContext | undefined,
	run: () => Promise<unknown>,
): Promise<unknown> {
	const policy = await getMcpToolPolicy(ctx?.userId ?? "", server.id, toolName);
	if (policy === "deny") {
		return {
			content: [
				{
					type: "text",
					text: "This tool is blocked by your MCP approval policy.",
				},
			],
			isError: true,
		};
	}

	if (policy !== "always" && ctx) {
		log.info(
			"[mcp-gate] tool=%s policy=%s stream=%s",
			toolName,
			policy ?? "none",
			ctx.streamId,
		);
		const res = await elicitApproval(ctx.streamId, ctx.userId, {
			serverName: server.name,
			toolName,
			args,
		});
		if (res.action !== "accept") {
			return {
				content: [
					{ type: "text", text: "User denied approval for this tool call." },
				],
				isError: true,
			};
		}
		if (res.decision === "allow-always" && ctx.userId) {
			try {
				await upsertMcpToolPolicy(ctx.userId, server.id, toolName, "always");
			} catch (error) {
				log.warn(
					"[mcp-policy] failed to persist allow-always for %s/%s: %s",
					server.name,
					toolName,
					error,
				);
			}
		}
	}

	return run();
}

/**
 * Connect a server, split its tools by MCP Apps visibility, and build the
 * namespaced `mcp_<slug>_<tool>` set to inject into the shared tools map.
 */
async function buildServerTools(
	userId: string,
	server: McpServerRow,
	clients: Map<string, MCPClient>,
	elicitContext?: ElicitationContext,
	inflight?: Map<string, Promise<MCPClient>>,
	builtCache?: Map<string, ToolSet>,
): Promise<{ tools: ToolSet; definitions: Map<string, ToolDefinition> }> {
	// A second `load_mcp_tool` for the same server in one request is a no-op:
	// re-listing costs a round trip and rebuilds every tool object for nothing.
	// The set is immutable once built (disabledTools is read from the row at
	// build time), so returning the cached one is safe.
	//
	// Definitions are not returned from the cached path: the caller's map was
	// filled by reference on the first build, so re-populating it would only
	// overwrite identical entries.
	const cached = builtCache?.get(server.id);
	if (cached) return { tools: cached, definitions: new Map() };
	const client = await getMcpClient(userId, server, clients, elicitContext, inflight);
	const definitions = await client.listTools();
	const { modelVisible } = splitMCPAppTools(definitions);
	const injected = client.toolsFromDefinitions(modelVisible);
	const slug = toSafeSlug(server.name);

	const disabled = new Set(
		Array.isArray(server.disabledTools) ? server.disabledTools : [],
	);
	const tools: ToolSet = {};
	const used = new Set<string>();
	// Raw MCP definitions, keyed by the final `mcp_<slug>_<tool>` name. This is
	// where argument shapes live: the handshake payload is JSON Schema, while the
	// wrapped AI-SDK tool's `inputSchema` is a Zod object that only exposes
	// `_def.typeName`. Reading shapes back out of the wrapper is how every tool
	// came to report `arguments: "{}"`.
	const byName = new Map<string, ToolDefinition>();
	for (const [toolName, toolDef] of Object.entries(injected)) {
		if (disabled.has(toolName)) continue;
		let name = `mcp_${slug}_${toolName}`;
		let counter = 2;
		while (used.has(name)) {
			name = `mcp_${slug}_${toolName}_${counter}`;
			counter += 1;
		}
		used.add(name);

		// The same object that produced this tool's description and schema.
		// `tools` is an array — find by name, not by index.
		const raw = modelVisible.tools.find((t) => t.name === toolName);
		if (raw) byName.set(name, raw as ToolDefinition);

		// `toolsFromDefinitions` sets `metadata.app` itself when the tool declares
		// a `ui://` resource (with mimeType + resourceUri) — that is what the SDK
		// surfaces as `part.toolMetadata.app`. App-backed tools render in the
		// iframe and don't need interactive approval, so they skip the gate.
		const existingMeta = (toolDef as Record<string, unknown>).metadata as
			| Record<string, unknown>
			| undefined;
		const app = existingMeta?.app as Record<string, unknown> | undefined;
		const isAppTool =
			!!app &&
			typeof app.resourceUri === "string" &&
			app.resourceUri.startsWith("ui://");

		// Wrap the real execute with the approval gate so every non-app call
		// respects the stored policy (or asks the user). `toolsFromDefinitions`
		// produces an `execute` that reaches the server; we decorate it, not
		// replace it.
		const rawExecute = (toolDef as Record<string, unknown>).execute;
		const wrappedExecute =
			!isAppTool && typeof rawExecute === "function"
				? async (args: Record<string, unknown>) =>
						runWithApproval(server, toolName, args ?? {}, elicitContext, () =>
							(rawExecute as (a: Record<string, unknown>) => Promise<unknown>)(
								args,
							),
						)
				: undefined;

		const toolWithExecute: Record<string, unknown> = {
			...(toolDef as object),
			...(wrappedExecute ? { execute: wrappedExecute } : {}),
		};

		if (
			app &&
			typeof app.resourceUri === "string" &&
			app.resourceUri.startsWith("ui://")
		) {
			tools[name] = {
				...toolWithExecute,
				metadata: {
					...existingMeta,
					app: {
						...app,
						serverId: server.id,
						serverName: server.name,
						toolName,
					},
				},
			} as never;
		} else {
			tools[name] = toolWithExecute as never;
		}
	}
	builtCache?.set(server.id, tools)
	return { tools, definitions: byName };
}

/**
 * Scan the last `window` messages for prior `load_mcp_tool` invocations and
 * return the unique connector ids. Auto-reinjects those connectors' tools at
 * request start so the model can keep calling their `mcp_<name>_<tool>` tools
 * directly across serverless requests, without a fresh `load_mcp_tool` each turn.
 */
export function extractLoadedMcpIds(messages: unknown[], window = 5): string[] {
	const ids = new Set<string>();
	for (const msg of messages.slice(-window)) {
		const parts = Array.isArray((msg as { parts?: unknown[] })?.parts)
			? (msg as { parts: unknown[] }).parts
			: [];
		for (const part of parts) {
			const p = part as {
				type?: string;
				toolName?: string;
				input?: { id?: string };
			};
			const isLoadCall =
				p?.type === "tool-load_mcp_tool" || p?.toolName === "load_mcp_tool";
			if (isLoadCall && typeof p?.input?.id === "string") ids.add(p.input.id);
		}
	}
	return [...ids];
}

/**
 * Build the MCP chat surface: a `load_mcp_tool` proxy plus auto-reinjected
 * tools for connectors loaded in the last few messages.
 *
 * `onlyCatalogIds` narrows the surface to specific catalogue servers. A sealed
 * agent that requires one connector passes its `capabilities.connections` here,
 * so it gets that connector and nothing else — not every app the user ever
 * connected. Omit it (the default) for the open Siora mode, which gets all.
 */
export async function buildMcpChatTools(
	userId: string,
	previousMessages: unknown[] = [],
	tools: ToolSet = {},
	elicitContext?: ElicitationContext,
	onlyCatalogIds?: string[],
	/**
	 * Called after a connector's tools are registered, so a caller can mirror
	 * them into another map — the code-mode host map, which is a different
	 * object from the turn's tool map.
	 */
	onRegister?: (serverId: string) => void,
): Promise<McpChatTools> {
	const allowed =
		onlyCatalogIds && onlyCatalogIds.length > 0
			? new Set(onlyCatalogIds)
			: null
	const servers = (await listUserMcpServers(userId)).filter(
		(s) => s.isEnabled && (!allowed || (s.catalogId != null && allowed.has(s.catalogId))),
	);
	const byId = new Map(servers.map((s) => [s.id, s]));
	const clients = new Map<string, MCPClient>();
	// One in-flight map per request, shared by every call site, so concurrent
	// tool calls from the same server join a single connect instead of racing.
	const inflight = new Map<string, Promise<MCPClient>>();
	// Built tool sets, so a repeat load is free.
	const built = new Map<string, ToolSet>();
	// Raw MCP definitions per server, filled in the same pass that builds the
	// tools. There is no second `listTools()` call — the handshake payload that
	// produces the tools is also the only accurate source of argument shapes.
	const definitions = new Map<string, ToolDefinition>();

	const loadOne = async (server: McpServerRow): Promise<string[]> => {
		try {
			const { tools: serverTools, definitions: serverDefs } =
				await buildServerTools(
					userId,
					server,
					clients,
					elicitContext,
					inflight,
					built,
				);
			for (const [name, def] of serverDefs) definitions.set(name, def);
			const names = Object.keys(serverTools);
			Object.assign(tools, serverTools);
			return names;
		} catch (error) {
			log.error("mcp load failed", server.id, server.name, error);
			return [];
		}
	};

	/**
	 * Narrowed to an allow-list: connect now, expose the real tools.
	 *
	 * `load_mcp_tool` exists so the open mode does not connect every connector a
	 * user ever added on every message. That reason does not apply here — a
	 * sealed agent declares one or two connectors, so one `initialize` +
	 * `tools/list` at request start is cheap, and the alternative costs the
	 * model a meta-tool hop before it can call anything real. That hop was also
	 * where "No tools exposed by this connector" came from: the model asked to
	 * load, the connect failed, and the failure surfaced as an empty list rather
	 * than an error.
	 *
	 * Eager connect fails loudly instead: a server that cannot be reached is
	 * logged, and the model simply does not see its tools.
	 */
	const eager = Boolean(onlyCatalogIds && onlyCatalogIds.length > 0)
	if (eager) {
		const loaded = await Promise.all(
			servers.map(async (server) => ({ server, names: await loadOne(server) })),
		)
		for (const { server, names } of loaded) {
			if (names.length === 0) {
				log.warn(
					"[mcp] connector %s (%s) exposed no tools — not reachable, or it lists none",
					server.name,
					server.id,
				)
			}
		}
	}

	/**
	 * MCP inspection, exposed to `list_tools({ type: "mcp" })`.
	 *
	 * One inspection tool for the whole platform: the model already calls
	 * `list_tools` for regular tools, so a second tool for connectors would be a
	 * second mental model for the same question — "what can I call, and how?".
	 *
	 * Inspecting **registers** the connector's tools on the same pass, so the very
	 * next call works. There is no separate "load" step and no state to carry:
	 * `load_mcp_tool` is gone.
	 *
	 * No `id` lists every enabled connector, so the model can discover what exists
	 * without knowing names up front.
	 */
	const inspectMcp = async (id?: string, query?: string) => {
		if (!id) {
			return {
				connectors: servers.map((s) => ({ id: s.id, name: s.name })),
				hint: "Pass an id to get that connector's tools and their arguments.",
			}
		}

		const server = byId.get(id)
		if (!server) {
			return {
				error: `Unknown connector id: ${id}`,
				available: servers.map((s) => ({ id: s.id, name: s.name })),
			}
		}

		const built = await loadOne(server)
		if (built.length === 0) {
			return {
				error: `Could not reach ${server.name}: the connector did not respond, or exposes no tools.`,
				id: server.id,
			}
		}

		// Register into the sandbox's live host map.
		//
		// `loadOne` writes into the tool map `buildMcpChatTools` was handed, which
		// is the turn's outer map — not the object the code-mode executor reads.
		// Without this copy the model could inspect a connector and still get
		// "not a function" on the very next line, which is exactly what happened
		// with Neon's 141 tools.
		onRegister?.(server.id)
		// Names AND argument shapes. The old `load_mcp_tool` returned names only,
		// which left the model guessing at arguments — the reason inspection is
		// worth a round trip at all.
		const described = built.map((name) => {
			const def = (tools as Record<string, { description?: string; inputSchema?: unknown }>)[name]
			const raw = definitions.get(name)
			return {
				name,
				// The MCP definition's own description is the authoritative one; the
				// wrapped tool's is the same text, but the raw one cannot be empty
				// because of a wrapper bug.
				description: (raw?.description ?? def?.description ?? "").split("\n")[0],
				arguments: summariseSchema(raw?.inputSchema, def?.inputSchema),
			}
		})

		// Cap what comes back. Neon exposes 141 tools; returning all of them with
		// schemas is ~20K tokens in a single result and buries the five that
		// matter. Anthropic caps tool search at 5 for the same reason.
		//
		// Matching is TOKEN-based, not substring: a tool name is
		// `mcp_neon_get_database_tables`, so the query "get database tables" has
		// no substring match but three token matches. Substring matching returned
		// an empty list for exactly that query.
		//
		// Everything stays callable regardless — this only limits what is listed.
		const tokens = (query ?? '')
			.toLowerCase()
			.split(/[^a-z0-9]+/)
			.filter((t) => t.length > 1)
		const scored = described
			.map((t) => {
				const haystack = `${t.name} ${t.description}`.toLowerCase()
				const score = tokens.reduce((n, tok) => (haystack.includes(tok) ? n + 1 : n), 0)
				return { t, score }
			})
			.filter((x) => (tokens.length === 0 ? true : x.score > 0))
			.sort((a, b) => b.score - a.score)
		const shown = scored.slice(0, 5).map((x) => x.t)

		return {
			id: server.id,
			name: server.name,
			// Callable immediately: this same call registered them.
			tools: shown,
			...(scored.length > shown.length
				? {
						truncated: true,
						total: scored.length,
						hint: `Showing 5 of ${scored.length} matches. Pass a narrower query, or call any tool by name — all ${described.length} are registered.`,
					}
				: {}),
		}
	}

	/**
	 * Render a tool's argument shape as a compact signature.
	 *
	 * Prefers the raw MCP JSON Schema; falls back to the wrapped Zod schema. The
	 * output is deliberately lossy — names, types, and which are optional. A full
	 * JSON Schema for Neon's 141 tools would be ~20K tokens and bury the five that
	 * matched.
	 *
	 * **Never returns `"{}"` for an unknown schema.** `{}` reads as "takes no
	 * arguments" and the model then omits required ones; `"unavailable"` says the
	 * truth and prompts a probe instead.
	 */
	function summariseSchema(rawSchema: unknown, zodSchema: unknown): string {
		const fromJson = summariseJsonSchema(rawSchema)
		if (fromJson) return fromJson
		const fromZod = summariseZodSchema(zodSchema)
		return fromZod ?? "unavailable"
	}

	/** JSON Schema → `{ project_id: string, sql: string }`. */
	function summariseJsonSchema(schema: unknown): string | null {
		const s = schema as
			| {
					type?: string
					properties?: Record<string, unknown>
					required?: string[]
					anyOf?: unknown[]
					oneOf?: unknown[]
			  }
			| undefined
		if (!s || typeof s !== "object") return null

		// Unwrap a top-level anyOf/oneOf to the first object branch.
		if (!s.properties && (s.anyOf || s.oneOf)) {
			const branch = (s.anyOf ?? s.oneOf ?? []).find(
				(b) => (b as { properties?: unknown })?.properties,
			)
			if (branch) return summariseJsonSchema(branch)
		}

		const props = s.properties
		if (!props || typeof props !== "object") {
			// A valid schema with no properties is a genuine "no arguments".
			return s.type === "object" ? "{ }" : null
		}

		const required = new Set(Array.isArray(s.required) ? s.required : [])
		const parts = Object.entries(props).map(([key, prop]) => {
			const p = prop as {
				type?: string | string[]
				enum?: unknown[]
				description?: string
				items?: unknown
				anyOf?: unknown[]
			}
			return `${key}${required.has(key) ? "" : "?"}: ${jsonType(p)}`
		})
		return parts.length > 0 ? `{ ${parts.join(", ")} }` : "{ }"
	}

	function jsonType(p: {
		type?: string | string[]
		enum?: unknown[]
		items?: unknown
		anyOf?: unknown[]
	}): string {
		if (Array.isArray(p.enum) && p.enum.length > 0) {
			const vals = p.enum.slice(0, 5).map((v) => JSON.stringify(v))
			return p.enum.length > 5 ? `${vals.join(" | ")}, …` : vals.join(" | ")
		}
		if (Array.isArray(p.anyOf) && p.anyOf.length > 0) {
			const types = p.anyOf.map((b) =>
				jsonType((b ?? {}) as { type?: string; enum?: unknown[]; items?: unknown }),
			)
			return [...new Set(types)].join(" | ")
		}
		const t = Array.isArray(p.type) ? p.type[0] : p.type
		switch (t) {
			case "string":
				return "string"
			case "number":
			case "integer":
				return "number"
			case "boolean":
				return "boolean"
			case "array": {
				const item = p.items as { type?: string } | undefined
				return `${item?.type ? jsonType(item) : "unknown"}[]`
			}
			case "object":
				return "object"
			case "null":
				return "null"
			default:
				return "unknown"
		}
	}

	/** Fallback: the wrapped Zod schema, which knows only type names. */
	function summariseZodSchema(schema: unknown): string | null {
		const shape = (schema as { shape?: Record<string, unknown> } | undefined)?.shape
		if (!shape) return null
		const entries = Object.entries(shape)
		if (entries.length === 0) return "{ }"
		const parts = entries.map(([key, field]) => {
			const f = field as { type?: string; isOptional?: () => boolean; _def?: { typeName?: string } }
			const typeName = f._def?.typeName ?? f.type ?? "unknown"
			const optional = typeof f.isOptional === "function" ? f.isOptional() : false
			return `${key}${optional ? "?" : ""}: ${typeName}`
		})
		return `{ ${parts.join(", ")} }`
	}

	// Auto-reinject connectors that were loaded in the last few messages so the
	// model can keep calling their tools directly across serverless requests.
	const previouslyLoadedIds = extractLoadedMcpIds(previousMessages);
	for (const id of previouslyLoadedIds) {
		const server = byId.get(id);
		if (!server) continue;
		await loadOne(server);
	}

	const closeAll = async () => {
		for (const client of clients.values()) await client.close().catch(() => {});
		clients.clear();
	};

	return {
		tools,
		closeAll,
		connectors: servers.map((s) => ({ id: s.id, name: s.name })),
		/** `list_tools({ type: "mcp" })` delegates here. */
		inspect: inspectMcp,
	};
}
