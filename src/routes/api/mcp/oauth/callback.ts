/**
 * /api/mcp/oauth/callback — the provider redirects back here after auth.
 *
 * Exchanges the code for tokens, persists them encrypted, and redirects the
 * browser back to /apps with a status flag the UI reads once.
 */
import { createFileRoute } from "@tanstack/react-router";
import type { ServerRouteContext } from "#/lib/api-route.ts";
import { getSession } from "#/lib/auth.ts";

export const Route = createFileRoute("/api/mcp/oauth/callback")({
	server: {
		handlers: {
			GET: async ({ request }: ServerRouteContext) => {
				const session = await getSession(request.headers);
				const userId = session?.user?.id;

				const url = new URL(request.url);
				const redirect = (status: "success" | "error", message?: string) => {
					const to = new URL("/apps", url.origin);
					to.searchParams.set("mcpOauth", status);
					if (message) to.searchParams.set("message", message.slice(0, 120));
					// Use a plain Response (not Response.redirect): TanStack's
					// mergeEventResponseHeaders mutates the headers of non-OK responses,
					// which throws on Response.redirect's immutable header list.
					return new Response(null, {
						status: 302,
						headers: { location: to.toString() },
					});
				};

				if (!userId) return redirect("error", "Sign in required");
				if (!session) return redirect("error", "Session not found");

				const error = url.searchParams.get("error");
				const errorDesc = url.searchParams.get("error_description");
				if (error) return redirect("error", errorDesc ?? error);

				const code = url.searchParams.get("code");
				const state = url.searchParams.get("state");
				if (!code || !state)
					return redirect("error", "Missing OAuth parameters");

				try {
					const { completeOauth } = await import("#/lib/mcp/oauth.ts");
					await completeOauth({ code, state, userId, origin: url.origin });
					return redirect("success");
				} catch (err) {
					return redirect(
						"error",
						err instanceof Error ? err.message : "OAuth failed",
					);
				}
			},
		},
	},
});
