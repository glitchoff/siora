/**
 * MCP OAuth — generic, discovery-based (RFC 9728), with dynamic client
 * registration, so any catalogue entry's OAuth works without hand-configuring a
 * provider. Managed creds (GitHub/Dropbox/Slack) are injected when present;
 * everything else registers itself dynamically. PKCE S256 always.
 *
 * State (verifier + client info + endpoints) is held in Redis between the
 * redirect-out and callback-in; tokens are persisted encrypted under
 * `mcp:<serverId>` (spec 03 — credential storage).
 */
import { createHash, randomBytes } from "node:crypto";
import { getBindings } from "#/lib/bindings.ts";
import { createLogger } from "#/lib/logger";
import {
	deleteOauthState,
	getOauthState,
	setOauthState,
} from "#/lib/mcp/redis.ts";
import {
	type McpCredential,
	readMcpSecret,
	saveMcpSecret,
} from "#/lib/mcp/secrets.ts";

const log = createLogger("mcp", "oauth");

interface ManagedProvider {
	authorizationUrl: string;
	tokenUrl: string;
	clientIdEnv: string;
	clientSecretEnv?: string;
	scope?: string;
}

const MANAGED: Record<string, ManagedProvider> = {
	github: {
		authorizationUrl: "https://github.com/login/oauth/authorize",
		tokenUrl: "https://github.com/login/oauth/access_token",
		clientIdEnv: "GITHUB_MCP_CLIENT_ID",
		clientSecretEnv: "GITHUB_MCP_CLIENT_SECRET",
		scope: "repo read:org read:user",
	},
	dropbox: {
		authorizationUrl: "https://www.dropbox.com/oauth2/authorize",
		tokenUrl: "https://api.dropboxapi.com/oauth2/token",
		clientIdEnv: "DROPBOX_MCP_CLIENT_ID",
		clientSecretEnv: "DROPBOX_MCP_CLIENT_SECRET",
		scope: "files.content.read files.metadata.read",
	},
	slack: {
		authorizationUrl: "https://slack.com/oauth/v2/authorize",
		tokenUrl: "https://slack.com/api/oauth.v2.access",
		clientIdEnv: "SLACK_MCP_CLIENT_ID",
		clientSecretEnv: "SLACK_MCP_CLIENT_SECRET",
		scope: "chat:write channels:read",
	},
};

export function getManagedProvider(catalogId: string): ManagedProvider | null {
	return MANAGED[catalogId] ?? null;
}

function pkceChallenge() {
	const verifier = randomBytes(32).toString("base64url");
	const challenge = createHash("sha256").update(verifier).digest("base64url");
	return { verifier, challenge };
}

interface AsMetadata {
	authorization_endpoint?: string;
	token_endpoint?: string;
	registration_endpoint?: string;
	issuer?: string;
	code_challenge_methods_supported?: string[];
}

interface RedisState {
	serverId: string;
	verifier: string;
	issuer: string;
	redirectUri: string;
	resource?: string;
	// generic OAuth:
	tokenEndpoint?: string;
	clientId?: string;
	clientSecret?: string;
	scope?: string;
}

const readBinding = (
	b: Record<string, unknown>,
	env: string,
): string | undefined =>
	typeof b[env] === "string" ? (b[env] as string).trim() : undefined;

/** RFC 9728: read `resource_metadata` from the server's WWW-Authenticate, then
 *  resolve the authorization-server metadata. */
async function discoverAs(url: string): Promise<AsMetadata> {
	const res = await fetch(url, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
			"mcp-protocol-version": "2026-07-28",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: {},
		}),
		redirect: "follow",
	});

	const www = res.headers.get("www-authenticate");
	const resourceMetadata = /resource_metadata="([^"]+)"/i.exec(www ?? "")?.[1];
	if (!resourceMetadata) {
		throw new Error(
			`No OAuth discovery metadata at ${url} — the server may need a different auth`,
		);
	}

	// Protected-resource metadata → list of authorization servers.
	const resourceRes = await fetch(resourceMetadata);
	const resourceDoc = (await resourceRes.json()) as {
		authorization_servers?: string[];
	};
	const asBase = resourceDoc.authorization_servers?.[0];
	if (!asBase)
		throw new Error(
			`No authorization server advertised by ${resourceMetadata}`,
		);

	const metadataUrl =
		asBase.replace(/\/+$/, "") + "/.well-known/oauth-authorization-server";
	const metaRes = await fetch(metadataUrl);
	const meta = (await metaRes.json()) as AsMetadata;

	if (!meta.authorization_endpoint || !meta.token_endpoint) {
		throw new Error("Authorization-server metadata is missing endpoints");
	}
	return meta;
}

/** Dynamic client registration (DCR) when the AS supports it. */
async function registerClient(meta: AsMetadata, redirectUri: string) {
	if (!meta.registration_endpoint) {
		throw new Error(
			"This server needs OAuth but does not support dynamic client registration, and no managed credentials are configured for it",
		);
	}
	const res = await fetch(meta.registration_endpoint, {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json" },
		body: JSON.stringify({
			client_name: "Siora",
			redirect_uris: [redirectUri],
			grant_types: ["authorization_code", "refresh_token"],
			response_types: ["code"],
			token_endpoint_auth_method: "none",
			application_type: "web",
		}),
	});
	const data = (await res.json()) as {
		client_id?: string;
		client_secret?: string;
		client_id_issued_at?: number;
		error?: string;
	};
	if (!res.ok || !data.client_id) {
		throw new Error(`Client registration failed: ${data.error ?? res.status}`);
	}
	return { clientId: data.client_id, clientSecret: data.client_secret ?? "" };
}

export interface OauthStartInput {
	serverId: string;
	catalogId: string | null;
	url: string;
	userId: string;
	transportType: string;
}

export async function buildOauthAuthorizationUrl(
	input: OauthStartInput,
	origin: string,
): Promise<{ authorizationUrl: string; state: string }> {
	const redirectUri = `${origin}/api/mcp/oauth/callback`;
	const { verifier, challenge } = pkceChallenge();
	const state = randomBytes(16).toString("base64url");

	const managed = input.catalogId ? getManagedProvider(input.catalogId) : null;

	let issuer: string | undefined;
	let statePayload: RedisState;
	let authorizationUrl: string;

	if (managed) {
		const bindings = await getBindings();
		const clientId = readBinding(
			bindings as Record<string, unknown>,
			managed.clientIdEnv,
		);
		if (!clientId) {
			throw new Error(
				`Missing ${managed.clientIdEnv} — set it as a worker secret to enable OAuth for ${input.catalogId}`,
			);
		}
		const clientSecret = managed.clientSecretEnv
			? (readBinding(
					bindings as Record<string, unknown>,
					managed.clientSecretEnv,
				) ?? "")
			: "";

		issuer = input.catalogId ?? input.url;
		statePayload = {
			serverId: input.serverId,
			verifier,
			issuer,
			redirectUri,
			resource: input.url,
			tokenEndpoint: managed.tokenUrl,
			clientId,
			clientSecret,
			scope: managed.scope,
		};
		authorizationUrl =
			managed.authorizationUrl +
			"?" +
			new URLSearchParams({
				client_id: clientId,
				redirect_uri: redirectUri,
				response_type: "code",
				code_challenge: challenge,
				code_challenge_method: "S256",
				state,
				...(managed.scope ? { scope: managed.scope } : {}),
			});
	} else {
		const meta = await discoverAs(input.url);
		const registered = await registerClient(meta, redirectUri);

		issuer = meta.issuer ?? meta.authorization_endpoint ?? input.url;
		statePayload = {
			serverId: input.serverId,
			verifier,
			issuer,
			redirectUri,
			resource: input.url,
			tokenEndpoint: meta.token_endpoint,
			clientId: registered.clientId,
			clientSecret: registered.clientSecret,
		};
		authorizationUrl =
			meta.authorization_endpoint +
			"?" +
			new URLSearchParams({
				client_id: registered.clientId,
				redirect_uri: redirectUri,
				response_type: "code",
				code_challenge: challenge,
				code_challenge_method: "S256",
				state,
			});
	}

	const stored = await setOauthState(state, statePayload);
	if (!stored) {
		throw new Error(
			"OAuth needs Redis (REDIS_URL / REDIS_API_KEY) to hold PKCE state",
		);
	}

	return { authorizationUrl, state };
}

export interface OauthCompleteInput {
	code: string;
	state: string;
	userId: string;
	origin: string;
}

export async function completeOauth(
	input: OauthCompleteInput,
): Promise<{ serverId: string }> {
	const payload = await getOauthState(input.state);
	if (!payload)
		throw new Error("OAuth state expired or invalid — please try again");
	await deleteOauthState(input.state);

	if (!payload.tokenEndpoint || !payload.clientId) {
		throw new Error("Incomplete OAuth state");
	}

	const form = new URLSearchParams({
		grant_type: "authorization_code",
		code: input.code,
		redirect_uri: payload.redirectUri ?? "",
		client_id: payload.clientId,
		code_verifier: payload.verifier,
	});
	if (payload.clientSecret) form.set("client_secret", payload.clientSecret);
	// RFC 8707 resource indicator — most MCP OAuth servers require it to be the
	// MCP endpoint URL (matches siora-chat's exchangeMcpOAuthCode).
	if (payload.resource) form.set("resource", payload.resource);

	const res = await fetch(payload.tokenEndpoint, {
		method: "POST",
		headers: {
			"content-type": "application/x-www-form-urlencoded",
			accept: "application/json",
		},
		body: form,
		redirect: "follow",
		cache: "no-store",
	});

	// Some token endpoints return 200 with a non-JSON or empty body, or an error
	// JSON without access_token, or Slack's `authed_user` nesting. Read raw text so
	// we report the real cause and handle the Slack shape.
	const text = await res.text();
	let data: {
		access_token?: string;
		refresh_token?: string;
		expires_in?: number;
		scope?: string;
		error?: string;
		error_description?: string;
		authed_user?: {
			access_token?: string;
			refresh_token?: string;
			expires_in?: number;
		};
	} = {};
	try {
		data = text ? JSON.parse(text) : {};
	} catch {
		throw new Error(
			`Token endpoint returned non-JSON (HTTP ${res.status}): ${text.slice(0, 160)}`,
		);
	}

	if (!data.access_token && data.authed_user?.access_token) {
		data.access_token = data.authed_user.access_token;
		data.refresh_token = data.authed_user.refresh_token ?? data.refresh_token;
		data.expires_in = data.authed_user.expires_in ?? data.expires_in;
	}

	if (!res.ok || !data.access_token) {
		throw new Error(
			data.error_description ||
				data.error ||
				`Token exchange failed (HTTP ${res.status})`,
		);
	}

	await saveMcpSecret(input.userId, payload.serverId, {
		issuer: payload.issuer,
		clientInformation: {
			clientId: payload.clientId,
			clientSecret: payload.clientSecret,
		},
		tokenEndpoint: payload.tokenEndpoint,
		accessToken: data.access_token,
		refreshToken: data.refresh_token,
		accessTokenExpiresAt: data.expires_in
			? Date.now() + data.expires_in * 1000
			: undefined,
		scopes: data.scope,
	});

	return { serverId: payload.serverId };
}

// Refresh margin: refresh 60s before the token actually expires, so a request
// racing the boundary doesn't send a token that's about to be rejected.
const REFRESH_SKEW_MS = 60_000;
// Cap the refresh call so a slow/hung token endpoint can't stall the chat turn.
const REFRESH_TIMEOUT_MS = 8_000;

/**
 * Refresh an OAuth access token before returning it, when it is expired (or
 * near-expiry) and a `refresh_token` + token endpoint are stored. Best-effort:
 * on any failure (no refresh token, network error, provider rejection) it logs
 * and returns the stored access token unchanged, so a stale-but-present token
 * is still sent rather than the whole call failing.
 */
async function maybeRefreshToken(
	userId: string,
	serverId: string,
	secret: Extract<McpCredential, { accessToken: string }>,
): Promise<string> {
	const { accessToken, accessTokenExpiresAt, refreshToken } = secret;
	// No refresh token, or we don't know when it expires → cannot refresh
	// (and no recorded expiry means it's treated as valid indefinitely).
	if (!refreshToken || !accessTokenExpiresAt) return accessToken;
	// Not expired yet (with skew) → use it as-is.
	if (Date.now() < accessTokenExpiresAt - REFRESH_SKEW_MS) return accessToken;
	// Token endpoint must be known to refresh.
	if (!secret.tokenEndpoint) return accessToken;

	const clientInfo = secret.clientInformation as
		| { clientId?: string; clientSecret?: string }
		| undefined;
	const clientId = clientInfo?.clientId;
	if (!clientId) return accessToken;

	try {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);
		try {
			const form = new URLSearchParams({
				grant_type: "refresh_token",
				refresh_token: refreshToken,
				client_id: clientId,
			});
			if (clientInfo?.clientSecret)
				form.set("client_secret", clientInfo.clientSecret);
			// RFC 8707 resource indicator — match what completeOauth sends.
			const resource = secret.issuer;
			if (resource) form.set("resource", resource);

			const res = await fetch(secret.tokenEndpoint, {
				method: "POST",
				headers: {
					"content-type": "application/x-www-form-urlencoded",
					accept: "application/json",
				},
				body: form,
				redirect: "follow",
				cache: "no-store",
				signal: controller.signal,
			});
			const text = await res.text();
			const data = (text ? JSON.parse(text) : {}) as {
				access_token?: string;
				refresh_token?: string;
				expires_in?: number;
				error?: string;
				error_description?: string;
			};
			if (!res.ok || !data.access_token) {
				log.warn(
					"mcp oauth refresh failed",
					serverId,
					data.error_description || data.error || res.status,
				);
				return accessToken;
			}

			await saveMcpSecret(userId, serverId, {
				issuer: secret.issuer,
				clientInformation: clientInfo,
				tokenEndpoint: secret.tokenEndpoint,
				accessToken: data.access_token,
				refreshToken: data.refresh_token ?? secret.refreshToken,
				accessTokenExpiresAt: data.expires_in
					? Date.now() + data.expires_in * 1000
					: undefined,
				scopes: secret.scopes,
			});
			return data.access_token;
		} finally {
			clearTimeout(timer);
		}
	} catch (error) {
		log.warn("mcp oauth refresh threw", serverId, error);
		return accessToken;
	}
}

/** Return an Authorization header for a connected server, or null. */
export async function resolveAuthHeader(
	userId: string,
	serverId: string,
): Promise<{ headerName: string; value: string } | null> {
	const secret = await readMcpSecret(userId, serverId);
	if (!secret) return null;
	if ("accessToken" in secret && secret.accessToken) {
		const token = await maybeRefreshToken(userId, serverId, secret);
		return { headerName: "Authorization", value: `Bearer ${token}` };
	}
	if ("headerValue" in secret && secret.headerValue) {
		return { headerName: secret.headerName, value: secret.headerValue };
	}
	return null;
}
