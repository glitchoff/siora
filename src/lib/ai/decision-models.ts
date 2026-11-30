/**
 * Decision-model catalog + Clairic runner.
 *
 * The CATALOG (what a picker/gate would show) plus the Clairic extraction
 * runner. Provider selection and the System One `runDecision` dispatch live in
 * `decision-provider.ts` (mirrors `provider.ts`) — import THAT module for
 * running decisions; import the catalog from either.
 *
 * ── A new class of model ──
 *
 * These are NOT language models and not AI-SDK model types, so there is no
 * generic provider factory to reach for (except the System One / Jev contract
 * they all share). They take a `state` + a schema of typed questions (or
 * `fields` for Clairic) and return per-option *probabilities* / extracted
 * values — no prose.
 *
 * ── Catalog ──
 *
 *   Cloudflare (AI binding):
 *     @cf/cloudflare/clef        selector "clef"        27B, 65,536 ctx, $0.24/M
 *     @cf/cloudflare/clef-flash  selector "clef-flash"   9B, 24,576 ctx, $0.038/M
 *     @cf/cloudflare/clef-omni   selector "clef-omni"   30B MoE, 64,000 ctx, $0.15/M
 *     @cf/cloudflare/clairic     selector "clairic"     65,536 ctx, $0.10/M (preview)
 *     ^ listed for the playground only — `runClairic` / `runDecision` throw
 *       behind the Workers AI flag (`workers-ai-flag.ts`).
 *   OpenRouter (fetch, System One compatible):
 *     respan/span-01-lite:free        free behavior-scoring decision model
 *     inception/mercury-decide:free   free structured decision model
 *   Amos (fetch, free public API, no key):
 *     amos-1-large    27B, 128K ctx — hardest calls
 *     amos-1-medium   9B, 128K ctx — most production decisions
 *     amos-1-small    2B, 256K ctx — photos, quotes, boxes
 *     amos-1-mini     0.5B, 9K ctx — smallest / cheapest
 *
 * Each endpoint is its OWN model id — Clef-flash is NOT a selector on Clef.
 *
 * NOTE: this module is infra-only for now — nothing in chat/tools/billing
 * consumes it yet. Wire it into a caller at the point a consumer appears.
 */
import { getBindings } from "#/lib/bindings";
import {
	assertWorkersAiEnabled,
	WORKERS_AI_MODELS_ENABLED,
} from "./workers-ai-flag.ts";

/** A typed question in the System One API (Clef family). */
export type DecisionQuestion =
	| {
			type: "noul";
			instructions: string;
			criteria?: Record<string, string>;
	  }
	| {
			type: "choice";
			instructions: string;
			criteria: Record<string, string>;
	  }
	| {
			type: "score";
			instructions: string;
			criteria: string[];
	  };

export type DecisionQuestions = Record<string, DecisionQuestion>;

export interface DecisionModel {
	/** Stable slug — the wire identifier. */
	value: string;
	label: string;
	description: string;
	provider: string;
	providerId: string;
	/** The Workers AI model id passed to `AI.run` (Clef family) — or the
	 *  OpenRouter model id for the fetch transport. */
	modelId: string;
	/** The `model` selector sent in the request body (clef / clef-flash / …). */
	requestModel: string;
	/** Context window in tokens. */
	contextWindow: number;
	/** Accepts embedded images alongside the state. */
	vision: boolean;
	/** Accepts embedded audio + video (Clef-omni only). */
	media?: "audio" | "video" | "audio-video";
	/** Max questions per request. */
	maxQuestions: number;
	/** USD per 1M input tokens. */
	inputPrice: number;
	/** When set, the model runs on OpenRouter's Decisions API
	 *  (`POST /api/alpha/decisions`) over `fetch` instead of the AI binding.
	 *  The value is the OpenRouter model id (e.g. `respan/span-01-lite:free`). */
	openRouterModelId?: string;
}

/**
 * Every decision model, including the Workers-AI-hosted ones. Kept exported so
 * flipping the flag back restores them — `DECISION_MODELS` below is the live
 * catalog the app actually serves.
 */
export const ALL_DECISION_MODELS: DecisionModel[] = [
	{
		value: "siora-cf-clef",
		label: "Clef",
		description: "Cloudflare's 27B multimodal decision model",
		provider: "Cloudflare",
		providerId: "cloudflare",
		modelId: "@cf/cloudflare/clef",
		requestModel: "clef",
		contextWindow: 65536,
		vision: true,
		maxQuestions: 64,
		inputPrice: 0.24,
	},
	{
		value: "siora-cf-clef-flash",
		label: "Clef Flash",
		description: "Cloudflare's fast 9B decision model",
		provider: "Cloudflare",
		providerId: "cloudflare",
		modelId: "@cf/cloudflare/clef-flash",
		requestModel: "clef-flash",
		contextWindow: 24576,
		vision: true,
		maxQuestions: 64,
		inputPrice: 0.038,
	},
	{
		value: "siora-cf-clef-omni",
		label: "Clef Omni",
		description: "Cloudflare 30B MoE decision model with audio + video input",
		provider: "Cloudflare",
		providerId: "cloudflare",
		modelId: "@cf/cloudflare/clef-omni",
		requestModel: "clef-omni",
		contextWindow: 64000,
		vision: true,
		media: "audio-video",
		maxQuestions: 64,
		inputPrice: 0.15,
	},
	{
		value: "siora-cf-clairic",
		label: "Clairic",
		description:
			"System One-style extraction / compute / estimate / forecast (preview)",
		provider: "Cloudflare",
		providerId: "cloudflare",
		modelId: "@cf/cloudflare/clairic",
		requestModel: "clairic",
		contextWindow: 65536,
		vision: true,
		maxQuestions: 0,
		inputPrice: 0.1,
	},
	{
		value: "siora-or-span-01-lite-free",
		label: "Span-01 Lite",
		description:
			"Respan behavior-scoring decision model (free tier) via OpenRouter — Jev/System One compatible",
		provider: "OpenRouter",
		providerId: "openrouter",
		modelId: "respan/span-01-lite:free",
		requestModel: "respan/span-01-lite:free",
		contextWindow: 32768,
		vision: false,
		maxQuestions: 64,
		inputPrice: 0,
		openRouterModelId: "respan/span-01-lite:free",
	},
	{
		value: "siora-or-mercury-decide-free",
		label: "Mercury Decide",
		description:
			"Inception structured decision model (free tier) via OpenRouter — System One compatible",
		provider: "OpenRouter",
		providerId: "openrouter",
		modelId: "inception/mercury-decide:free",
		requestModel: "inception/mercury-decide:free",
		contextWindow: 32768,
		vision: false,
		maxQuestions: 64,
		inputPrice: 0,
		openRouterModelId: "inception/mercury-decide:free",
	},

	// ── Amos (public API by Zaid/Scira — no key, System One compatible) ──
	{
		value: "siora-amos-1-large",
		label: "Amos 1 Large",
		description:
			"27B, 128K ctx — long policies and multi-step calls (76.1% typed)",
		provider: "Amos",
		providerId: "amos",
		modelId: "amos-1-large",
		requestModel: "amos-1-large",
		contextWindow: 131072,
		vision: true,
		maxQuestions: 64,
		inputPrice: 0,
	},
	{
		value: "siora-amos-1-medium",
		label: "Amos 1 Medium",
		description: "9B, 128K ctx — most production decisions (76.5% typed, 61ms)",
		provider: "Amos",
		providerId: "amos",
		modelId: "amos-1-medium",
		requestModel: "amos-1-medium",
		contextWindow: 131072,
		vision: true,
		maxQuestions: 64,
		inputPrice: 0,
	},
	{
		value: "siora-amos-1-small",
		label: "Amos 1 Small",
		description:
			"2B, 256K ctx — high volume, photos/quotes/boxes (69.5% typed, 48ms)",
		provider: "Amos",
		providerId: "amos",
		modelId: "amos-1-small",
		requestModel: "amos-1-small",
		contextWindow: 262144,
		vision: true,
		maxQuestions: 64,
		inputPrice: 0,
	},
	{
		value: "siora-amos-1-mini",
		label: "Amos 1 Mini",
		description:
			"0.5B, 9K ctx — runs on laptop CPU, the served default (64.6% typed, 27ms)",
		provider: "Amos",
		providerId: "amos",
		modelId: "amos-1-mini",
		requestModel: "amos-1-mini",
		contextWindow: 9216,
		vision: true,
		maxQuestions: 64,
		inputPrice: 0,
	},
];

export function getDecisionModelBySlug(
	slug: string | null | undefined,
): DecisionModel | undefined {
	if (!slug) return undefined;
	return DECISION_MODELS.find((m) => m.value === slug);
}

/**
 * The live catalog: every entry, minus the Cloudflare ones while the Workers AI
 * flag is off. The Cloudflare entries stay in `ALL_DECISION_MODELS` above, so
 * flipping the flag back restores them with no other edit.
 */
export const DECISION_MODELS: DecisionModel[] = ALL_DECISION_MODELS.filter(
	(m) => WORKERS_AI_MODELS_ENABLED || m.providerId !== "cloudflare",
);

export function getDecisionModelOrDefault(
	slug: string | null | undefined,
): DecisionModel {
	return getDecisionModelBySlug(slug) ?? getDefaultDecisionModel();
}

/** Default decision model — Clef-flash (fast + cheapest). */
export const DEFAULT_DECISION_MODEL = "siora-cf-clef-flash";

/**
 * The model a missing slug resolves to. Normally Clef-flash; while the
 * Workers AI flag is off it steps over every Cloudflare-hosted entry to the
 * first one that still works (Span-01 Lite on OpenRouter), so a stale client
 * lands on a callable model instead of one that always throws.
 */
function getDefaultDecisionModel(): DecisionModel {
	const preferred = getDecisionModelBySlug(DEFAULT_DECISION_MODEL);
	if (preferred && (WORKERS_AI_MODELS_ENABLED || preferred.providerId !== "cloudflare")) {
		return preferred;
	}
	return (
		DECISION_MODELS.find(
			(m) => WORKERS_AI_MODELS_ENABLED || m.providerId !== "cloudflare",
		) ?? DECISION_MODELS[0]
	);
}

/** An embedded media input for Clef / Clairic. `data` is base64 (or bytes). */
export interface DecisionMediaInput {
	data: string | ArrayBuffer;
	mediaType?: string;
}

export interface RunDecisionInput {
	/** The content to evaluate: string, or structured data (object/array). */
	state: string | Record<string, unknown> | unknown[];
	questions: DecisionQuestions;
	images?: DecisionMediaInput[];
	audio?: DecisionMediaInput[];
	videos?: DecisionMediaInput[];
}

export type DecisionAnswer = {
	noul?: number;
	choice?: string;
	probabilities?: Record<string, number>;
	score?: number;
	confidence?: number;
};

export interface RunDecisionResult {
	model: string;
	answers: Record<string, DecisionAnswer>;
	usage?: { input_tokens?: number; output_tokens?: number };
}

/* ── Clairic (extraction / compute / estimate / forecast) ─────────────────────
 * A System One-style model in the same family as Clef, but with a `fields`
 * schema (text/date/number/list/estimate) instead of `questions`
 * (noul/choice/score). Separate runner because the request/response shape
 * differs. */

/** A typed field spec in the Clairic API. */
export type ClairicField =
	| { type: "text"; instructions?: string }
	| { type: "date"; instructions?: string }
	| { type: "number"; decimals?: number; unit?: string; instructions?: string }
	| { type: "list"; items: "text" | "number"; instructions?: string }
	| {
			type: "estimate";
			min: number;
			max: number;
			step: number;
			instructions?: string;
	  };

export type ClairicFields = Record<string, ClairicField>;

export interface RunClairicInput {
	/** The text to read and predict from. */
	state: string;
	fields: ClairicFields;
	images?: DecisionMediaInput[];
	/** ISO date anchoring dates written without a year. */
	referenceDate?: string;
}

export interface RunClairicResult {
	model: string;
	answers: Record<string, unknown>;
	truncated?: boolean;
	usage?: Record<string, unknown>;
}

/** Run Clairic (`@cf/cloudflare/clairic`) against a state + fields. */
export async function runClairic(
	input: RunClairicInput,
): Promise<RunClairicResult> {
	// Clairic runs on Workers AI — same hard flag as chat.
	assertWorkersAiEnabled("runClairic");
	const bindings = await getBindings();
	if (!bindings.AI) {
		throw new Error("runClairic requires the AI binding.");
	}

	const body: Record<string, unknown> = {
		model: "clairic",
		state: input.state,
		fields: input.fields,
	};
	if (input.images?.length) {
		body.images = input.images.map((img) => ({
			data: img.data,
			...(img.mediaType ? { mediaType: img.mediaType } : {}),
		}));
	}
	if (input.referenceDate) body.reference_date = input.referenceDate;

	const result = (await bindings.AI.run("@cf/cloudflare/clairic", body)) as {
		answers?: Record<string, unknown>;
		truncated?: boolean;
		usage?: Record<string, unknown>;
	};

	if (!result?.answers) {
		throw new Error("Clairic returned no answers");
	}

	return {
		model: "clairic",
		answers: result.answers,
		truncated: result.truncated,
		usage: result.usage,
	};
}
