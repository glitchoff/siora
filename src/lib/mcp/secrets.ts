/**
 * Secrets — one encrypted JSON payload per MCP server (D8).
 *
 * AES-256-GCM with `MASTER_KEY` from the worker environment. `MASTER_KEY` is
 * required and we throw when it is absent, rather than silently degrading. One
 * key format, one key name (`mcp:<serverId>`), no legacy fallback.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "#/db";
import { secrets as secretsTable } from "#/db/schema.ts";

export type McpCredential =
	| { headerName: string; headerValue: string }
	| {
			issuer: string;
			clientInformation?: unknown;
			tokenEndpoint?: string;
			accessToken: string;
			refreshToken?: string;
			accessTokenExpiresAt?: number;
			scopes?: string;
	  };

const KEY_NAME = (serverId: string) => `mcp:${serverId}`;

function keyBytes(key: string): Buffer {
	const b = Buffer.from(key);
	// Accept hex (64 chars) or any >= 32-byte raw string.
	if (b.length === 64 && /^[0-9a-fA-F]+$/.test(key))
		return Buffer.from(key, "hex");
	if (b.length >= 32) return b.subarray(0, 32);
	throw new Error("MASTER_KEY must be at least 32 bytes (or 64 hex chars)");
}

function encryptWith(
	plaintext: string,
	key: string,
): { ciphertext: string; iv: string } {
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", keyBytes(key), iv);
	const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
	const tag = cipher.getAuthTag();
	return {
		ciphertext: Buffer.concat([enc, tag]).toString("base64"),
		iv: iv.toString("base64"),
	};
}

function decryptWith(ciphertext: string, iv: string, key: string): string {
	const raw = Buffer.from(ciphertext, "base64");
	const authTag = raw.subarray(raw.length - 16);
	const data = raw.subarray(0, raw.length - 16);
	const decipher = createDecipheriv(
		"aes-256-gcm",
		keyBytes(key),
		Buffer.from(iv, "base64"),
	);
	decipher.setAuthTag(authTag);
	return Buffer.concat([decipher.update(data), decipher.final()]).toString(
		"utf8",
	);
}

async function masterKey(): Promise<string> {
	const { getBindings } = await import("#/lib/bindings.ts");
	const b = await getBindings();
	const key = b.MASTER_KEY?.trim();
	if (!key)
		throw new Error(
			"MASTER_KEY is required to store or read MCP credentials (D8)",
		);
	return key;
}

export async function saveMcpSecret(
	userId: string,
	serverId: string,
	payload: McpCredential,
): Promise<void> {
	const db = await getDb();
	const { ciphertext, iv } = encryptWith(
		JSON.stringify(payload),
		await masterKey(),
	);
	await db
		.insert(secretsTable)
		.values({ userId, secretKey: KEY_NAME(serverId), ciphertext, iv })
		.onConflictDoUpdate({
			target: [secretsTable.userId, secretsTable.secretKey],
			set: { ciphertext, iv },
		});
}

export async function readMcpSecret(
	userId: string,
	serverId: string,
): Promise<McpCredential | null> {
	const db = await getDb();
	const [row] = await db
		.select()
		.from(secretsTable)
		.where(
			and(
				eq(secretsTable.userId, userId),
				eq(secretsTable.secretKey, KEY_NAME(serverId)),
			),
		);
	if (!row) return null;
	try {
		return JSON.parse(
			decryptWith(row.ciphertext, row.iv, await masterKey()),
		) as McpCredential;
	} catch {
		return null;
	}
}

export async function deleteMcpSecret(
	userId: string,
	serverId: string,
): Promise<void> {
	const db = await getDb();
	await db
		.delete(secretsTable)
		.where(
			and(
				eq(secretsTable.userId, userId),
				eq(secretsTable.secretKey, KEY_NAME(serverId)),
			),
		);
}

export async function hasMcpSecret(
	userId: string,
	serverId: string,
): Promise<boolean> {
	const secret = await readMcpSecret(userId, serverId);
	if (!secret) return false;
	return "accessToken" in secret ? !!secret.accessToken : !!secret.headerValue;
}

export async function getOauthAccessToken(
	userId: string,
	serverId: string,
): Promise<string | null> {
	const secret = await readMcpSecret(userId, serverId);
	if (!secret || !("accessToken" in secret)) return null;
	return secret.accessToken || null;
}
