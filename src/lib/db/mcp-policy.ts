/**
 * MCP tool approval policies.
 *
 * One row per (user, server, tool): "always" auto-runs the tool, "deny"
 * blocks it. A missing row means the user is asked each time (allow once /
 * allow always / deny). Every function is scoped by `userId` — a policy is
 * only ever reachable through its owner.
 */
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "#/db";
import { mcpServers, mcpToolPolicies } from "#/db/schema.ts";

export type McpPolicyAction = "always" | "deny";

/** Resolves the stored policy for a (user, server, tool) triple. */
export async function getMcpToolPolicy(
	userId: string,
	serverId: string,
	toolName: string,
): Promise<McpPolicyAction | null> {
	const db = await getDb();
	const [row] = await db
		.select({ action: mcpToolPolicies.action })
		.from(mcpToolPolicies)
		.where(
			and(
				eq(mcpToolPolicies.userId, userId),
				eq(mcpToolPolicies.serverId, serverId),
				eq(mcpToolPolicies.toolName, toolName),
			),
		)
		.limit(1);
	return row?.action ?? null;
}

/** Creates or updates a policy for a (user, server, tool) triple. */
export async function upsertMcpToolPolicy(
	userId: string,
	serverId: string,
	toolName: string,
	action: McpPolicyAction,
) {
	const db = await getDb();
	const [row] = await db
		.insert(mcpToolPolicies)
		.values({ userId, serverId, toolName, action })
		.onConflictDoUpdate({
			target: [
				mcpToolPolicies.userId,
				mcpToolPolicies.serverId,
				mcpToolPolicies.toolName,
			],
			set: { action, updatedAt: new Date() },
		})
		.returning();
	return row;
}

/** Removes a single policy row (scoped to the owning user). */
export async function deleteMcpToolPolicy(userId: string, id: string) {
	const db = await getDb();
	await db
		.delete(mcpToolPolicies)
		.where(and(eq(mcpToolPolicies.id, id), eq(mcpToolPolicies.userId, userId)));
}

/** Lists all policies for a user, joined with the server name for display. */
export async function listMcpPolicies(userId: string) {
	const db = await getDb();
	return db
		.select({
			id: mcpToolPolicies.id,
			serverId: mcpToolPolicies.serverId,
			serverName: mcpServers.name,
			toolName: mcpToolPolicies.toolName,
			action: mcpToolPolicies.action,
			updatedAt: mcpToolPolicies.updatedAt,
		})
		.from(mcpToolPolicies)
		.innerJoin(mcpServers, eq(mcpToolPolicies.serverId, mcpServers.id))
		.where(eq(mcpToolPolicies.userId, userId))
		.orderBy(desc(mcpToolPolicies.updatedAt));
}
