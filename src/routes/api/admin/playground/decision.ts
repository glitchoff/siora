/**
 * POST /api/admin/playground/decision — run a decision-model test.
 *
 * GATED: `requireAdmin(request.headers)` runs before any AI module is loaded.
 *
 * The Clef family (Clef / Clef-flash / Clef-omni) uses the `questions` schema;
 * Clairic uses a `fields` schema. This route dispatches on the selected model.
 *
 * Body (Clef family):
 *   { model?: string, state: string|object|array, questions: { id: {type,...} } }
 * Body (Clairic):
 *   { model: "siora-cf-clairic", state: string, fields: { id: {type,...} },
 *     referenceDate?: string }
 *
 * Returns:
 *   { ok, kind: 'clef'|'clairic', model, answers, usage? }
 *
 * Never throws on a model failure — returns { error } so the playground can
 * render the failure inline instead of crashing.
 */
import { createFileRoute } from "@tanstack/react-router";

type DecisionBody = {
	model?: string;
	state: unknown;
	questions?: Record<string, unknown>;
	fields?: Record<string, unknown>;
	referenceDate?: string;
	images?: string[];
};

export const Route = createFileRoute("/api/admin/playground/decision")({
	server: {
		handlers: {
			POST: async ({ request }: { request: Request }) => {
				const { requireAdmin, adminError } = await import(
					"../../../../lib/admin-server"
				);
				const gate = await requireAdmin(request.headers);
				if (!gate.ok) return adminError(gate.status);

				let body: DecisionBody;
				try {
					body = (await request.json()) as DecisionBody;
				} catch {
					return Response.json({ error: "Invalid JSON body" }, { status: 400 });
				}
				if (
					body.state === undefined ||
					body.state === null ||
					body.state === ""
				) {
					return Response.json(
						{ error: "state must not be empty" },
						{ status: 400 },
					);
				}

				try {
					const { runDecision, runClairic, getDecisionModelBySlug } =
						await import("../../../../lib/ai/decision-provider");
					const info = getDecisionModelBySlug(body.model);

					if (info?.value === "siora-cf-clairic" || body.fields) {
						// Clairic: fields schema (fall back to clairic model when unselected).
						if (!body.fields || Object.keys(body.fields).length === 0) {
							return Response.json(
								{ error: "fields must not be empty" },
								{ status: 400 },
							);
						}
						const result = await runClairic({
							state: String(body.state),
							fields: body.fields as never,
							images: toMediaInputs(body.images),
							referenceDate: body.referenceDate,
						});
						return Response.json({
							ok: true,
							kind: "clairic",
							model: result.model,
							answers: result.answers,
							truncated: result.truncated,
							usage: result.usage,
						});
					}

					// Clef family: questions schema.
					const questions = body.questions;
					if (!questions || Object.keys(questions).length === 0) {
						return Response.json(
							{ error: "questions must not be empty" },
							{ status: 400 },
						);
					}
					const result = await runDecision(body.model, {
						state: body.state as never,
						questions: questions as never,
						images: toMediaInputs(body.images),
					});
					return Response.json({
						ok: true,
						kind: "clef",
						model: result.model,
						answers: result.answers,
						usage: result.usage,
					});
				} catch (err) {
					console.error("[api/admin/playground/decision]", err);
					return Response.json(
						{ error: err instanceof Error ? err.message : "Run failed" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

/** Base64 data-URLs (from the playground upload) -> DecisionMediaInput. */
function toMediaInputs(images?: string[]) {
	const list = images?.filter(Boolean) ?? [];
	return list.map((base64) => {
		const mimeType = base64.startsWith("data:")
			? base64.slice(5, base64.indexOf(";")) || "image/png"
			: "image/png";
		return { data: base64, mimeType };
	});
}
