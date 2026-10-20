/**
 * Decision-model provider abstraction.
 *
 * Mirrors `provider.ts`: the catalog lives in `decision-models.ts`; THIS module
 * owns provider selection and exposes a single `runDecision(slug, input)`
 * facade. Adding a decision provider (or model) never touches the playground
 * route — register it here.
 *
 * ── Providers ──
 *
 *   `cloudflare`  Clef / Clef-flash / Clef-omni / Clairic on the Workers AI
 *                 `AI` binding (`AI.run`). System One request/response shape.
 *
 *   `openrouter`  Respan Span-01 Lite (and any OpenRouter decision model) on
 *                 OpenRouter's Decisions API (`POST /api/alpha/decisions`)
 *                 over `fetch`, authed with `OPENROUTER_API_KEY`. Same System
 *                 One shape as Clef — the whole OpenRouter decisions catalog is
 *                 Jev/System-One compatible, so adding a model is a catalog
 *                 entry, no new provider code.
 *
 *   `typesafe`   (future) TypeSafe AI / Jev via `@ai-sdk/typesafe-ai`
 *                 (`createTypeSafeAi().decisionModel(...)` driven through the
 *                 AI SDK `experimental_decide`). The SDK appends `/systemone`
 *                 to its baseURL, so it is NOT pointed at OpenRouter's
 *                 `/api/alpha/decisions` (which lives under a different path) —
 *                 it uses TypeSafe's own endpoint. Register as a third provider
 *                 when a Jev consumer appears.
 *
 * Every provider returns the SAME normalized shape (`RunDecisionResult`), so a
 * caller can't tell which transport served the answer.
 */
import { getBindings } from '#/lib/bindings'
import {
	getDecisionModelOrDefault,
	type DecisionAnswer,
	type DecisionModel,
	type DecisionMediaInput,
	type RunDecisionInput,
	type RunDecisionResult,
} from './decision-models.ts'

/**
 * A resolved decision-model handle. `run` executes one decision against the
 * model's native transport and returns the normalized result.
 */
export interface ResolvedDecisionModel {
	/** The catalog entry — capabilities, pricing, defaults. */
	model: DecisionModel
	/** Execute the decision. */
	run: (input: RunDecisionInput) => Promise<RunDecisionResult>
}

/** A decision-model provider: resolves a request-model id to a runnable handle. */
interface DecisionProvider {
	id: string
	resolve: (model: DecisionModel) => ResolvedDecisionModel
}

/** Workers AI binding provider — Clef / Clef-flash / Clef-omni / Clairic. */
const cloudflareProvider: DecisionProvider = {
	id: 'cloudflare',
	resolve(model) {
		return { model, run: (input) => runCloudflareDecision(model, input) }
	},
}

/** OpenRouter Decisions API provider — Span-01 Lite and friends (fetch). */
const openRouterProvider: DecisionProvider = {
	id: 'openrouter',
	resolve(model) {
		return { model, run: (input) => runOpenRouterDecision(model, input) }
	},
}

/** Providers keyed by the catalog's `providerId`. */
const DECISION_PROVIDERS: Record<string, DecisionProvider> = {
	cloudflare: cloudflareProvider,
	openrouter: openRouterProvider,
}

/**
 * Resolves a slug to a decision-model handle. Unknown or missing slugs fall
 * back to the default model (Clef-flash) rather than erroring, so a stale
 * client can't break the call. Throws only if the provider isn't registered.
 */
export async function resolveDecisionModel(
	slug: string | null | undefined,
): Promise<ResolvedDecisionModel> {
	const model = getDecisionModelOrDefault(slug)
	const provider = DECISION_PROVIDERS[model.providerId]
	if (!provider) {
		throw new Error(`No decision provider registered for "${model.providerId}"`)
	}
	return provider.resolve(model)
}

/**
 * Run a decision against the model for `slug` (or the default). Facade over
 * `resolveDecisionModel` — the API route / playground call this and nothing
 * else.
 */
export async function runDecision(
	slug: string | null | undefined,
	input: RunDecisionInput,
): Promise<RunDecisionResult> {
	const { run } = await resolveDecisionModel(slug)
	return run(input)
}

/** Build the System One request body for a Clef/OpenRouter decision. */
function buildDecisionBody(
	model: DecisionModel,
	input: RunDecisionInput,
): Record<string, unknown> {
	const body: Record<string, unknown> = {
		model: model.requestModel,
		state: input.state,
		questions: input.questions,
	}
	const media = (list: DecisionMediaInput[] | undefined, key: string) => {
		if (list?.length) {
			body[key] = list.map((m) => ({
				data: m.data,
				...(m.mediaType ? { mediaType: m.mediaType } : {}),
			}))
		}
	}
	media(input.images, 'images')
	media(input.audio, 'audio')
	media(input.videos, 'videos')
	return body
}

/** Run a Clef-family model on the Workers AI binding. */
async function runCloudflareDecision(
	model: DecisionModel,
	input: RunDecisionInput,
): Promise<RunDecisionResult> {
	const bindings = await getBindings()
	if (!bindings.AI) {
		throw new Error(
			'runDecision requires the AI binding. Add AI to wrangler.jsonc and deploy.',
		)
	}

	const result = (await bindings.AI.run(
		model.modelId,
		buildDecisionBody(model, input),
	)) as {
		model?: string
		answers?: Record<string, DecisionAnswer>
		usage?: RunDecisionResult['usage']
	}

	if (!result?.answers) {
		throw new Error(`Decision model ${model.value} returned no answers`)
	}

	return {
		model: result.model ?? model.modelId,
		answers: result.answers,
		usage: result.usage,
	}
}

/**
 * Run an OpenRouter decision model (e.g. `respan/span-01-lite:free`) via the
 * Decisions API (`POST https://openrouter.ai/api/alpha/decisions`), which speaks
 * the same System One / Jev shape as Clef. Uses the `OPENROUTER_API_KEY` binding.
 */
async function runOpenRouterDecision(
	model: DecisionModel,
	input: RunDecisionInput,
): Promise<RunDecisionResult> {
	const bindings = await getBindings()
	const apiKey = bindings.OPENROUTER_API_KEY
	if (!apiKey) {
		throw new Error(
			'runDecision (OpenRouter) requires the OPENROUTER_API_KEY binding. ' +
				'Set it with `wrangler secret put OPENROUTER_API_KEY`.',
		)
	}

	const body = buildDecisionBody(model, input)
	const res = await fetch('https://openrouter.ai/api/alpha/decisions', {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${apiKey}`,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify(body),
	})

	if (!res.ok) {
		const text = await res.text().catch(() => '')
		throw new Error(
			`OpenRouter decisions request failed (${res.status}): ${text.slice(0, 500)}`,
		)
	}

	const result = (await res.json()) as {
		model?: string
		answers?: Record<string, DecisionAnswer>
		usage?: RunDecisionResult['usage']
	}
	if (!result?.answers) {
		throw new Error(`OpenRouter decision model ${model.value} returned no answers`)
	}

	return {
		model: result.model ?? model.modelId,
		answers: result.answers,
		usage: result.usage,
	}
}

// Re-export the catalog helpers so callers import decision stuff from one place.
export {
	getDecisionModelBySlug,
	getDecisionModelOrDefault,
	runClairic,
	DECISION_MODELS,
	type DecisionModel,
	type DecisionQuestions,
	type DecisionAnswer,
	type DecisionMediaInput,
	type RunDecisionInput,
	type RunDecisionResult,
} from './decision-models.ts'
export type { ClairicField, ClairicFields, RunClairicInput, RunClairicResult } from './decision-models.ts'