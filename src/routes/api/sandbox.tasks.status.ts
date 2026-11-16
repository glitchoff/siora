/**
 * POST /api/sandbox/tasks/status — read one background task's current state.
 *
 * Exists so a running task card can show live output. Before this, the card
 * had no way to learn anything until the task *finished* (the `chat:task` WS
 * frame only fires on completion), so a task that ran for two minutes looked
 * like an empty stub with a spinner the whole time.
 *
 * Same shape as `cancel`/`start`: flat path, ids in the body, auth off the
 * session cookie, DO keyed by threadId. This is a read, so it is deliberately
 * cheap — the DO's `taskStatus` does one `kill -0` probe and one `tail`.
 */
import { createFileRoute } from "@tanstack/react-router";
import type { ServerRouteContext } from "#/lib/api-route.ts";
import { getSession } from "#/lib/auth.ts";
import { SandboxSession } from "#/lib/sandbox/session";

export const Route = createFileRoute("/api/sandbox/tasks/status")({
	server: {
		handlers: {
			POST: async ({ request }: ServerRouteContext) => {
				const session = await getSession(request.headers);
				const userId = session?.user?.id;
				if (!userId) {
					return Response.json({ error: "Unauthorized" }, { status: 401 });
				}

				let body: { threadId?: string; taskId?: string; tailLines?: number };
				try {
					body = (await request.json()) as {
						threadId?: string;
						taskId?: string;
						tailLines?: number;
					};
				} catch {
					return Response.json({ error: "Invalid JSON" }, { status: 400 });
				}
				const { threadId, taskId, tailLines } = body;
				if (!threadId || !taskId) {
					return Response.json(
						{ error: "Missing threadId or taskId" },
						{ status: 400 },
					);
				}

				try {
					const sandbox = new SandboxSession(userId, threadId);
					const result = await sandbox.taskStatus(taskId, tailLines);
					if (result.error) {
						return Response.json(result, { status: 404 });
					}
					return Response.json(result);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					return Response.json({ error: msg }, { status: 500 });
				}
			},
		},
	},
});
