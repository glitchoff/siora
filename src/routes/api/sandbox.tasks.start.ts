/**
 * POST /api/sandbox/tasks/start — promote a command into a background task.
 *
 * The "Run in background" button on a slow foreground `sandbox_bash` card calls
 * this. It is the user's override for when the model did not pass
 * `background: true` but the work clearly wants to run detached.
 *
 * Same auth and DO as the tool path — this is not a second implementation of
 * the queue, just another door into `SandboxSession.taskStart`.
 */
import { createFileRoute } from "@tanstack/react-router";
import type { ServerRouteContext } from "#/lib/api-route.ts";
import { getSession } from "#/lib/auth.ts";
import { SandboxSession } from "#/lib/sandbox/session";

export const Route = createFileRoute("/api/sandbox/tasks/start")({
	server: {
		handlers: {
			POST: async ({ request }: ServerRouteContext) => {
				const session = await getSession(request.headers);
				const userId = session?.user?.id;
				if (!userId) {
					return Response.json({ error: "Unauthorized" }, { status: 401 });
				}

				let body: { threadId?: string; command?: string; label?: string };
				try {
					body = (await request.json()) as {
						threadId?: string;
						command?: string;
						label?: string;
					};
				} catch {
					return Response.json({ error: "Invalid JSON" }, { status: 400 });
				}

				const { threadId, command, label } = body;
				if (!threadId || !command) {
					return Response.json(
						{ error: "Missing threadId or command" },
						{ status: 400 },
					);
				}

				try {
					const sandbox = new SandboxSession(userId, threadId);
					const result = await sandbox.taskStart(command, { label });
					// The concurrency limit returns { error } rather than throwing — pass
					// it through so the card can show why the button did nothing.
					if (result.error) {
						return Response.json(result, { status: 409 });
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
