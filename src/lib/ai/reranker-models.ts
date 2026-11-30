/**
 * Reranker-model catalog + resolution.
 *
 * One self-contained module: the catalog (what a picker/gate would show) plus a
 * ready-to-use `rerankDocuments` helper backed by the AI SDK `rerank` function
 * and the shared Workers AI provider (`getWorkersAI`). Import it directly from
 * agents or server code.
 *
 * ── Wire shape ──
 *
 * The provider factory's `.reranking(modelId)` returns a `WorkersAIRerankingModel`
 * (implements the AI SDK `RerankingModelV4`). The AI SDK `rerank` turns
 * `{ documents: string[], query, topN }` into the Workers AI native body
 * `{ query, contexts: [{ text }], top_k }` and maps the `{ response: [{ id,
 * score }] }` output back to `ranking` entries (`originalIndex`, `score`,
 * `document`).
 *
 * Only models live on the Workers AI catalog (2026-10) are listed. BGE Reranker
 * v2-M3 exists in siora-chat but resolves to `unavailable` on the current CF
 * catalog, so it is omitted here.
 *
 * Pricing is Cloudflare's published USD per 1M *input* tokens.
 *
 * NOTE: this module is infra-only for now — nothing in chat/tools/billing
 * consumes it yet. Wire it into a caller (hybrid search, semantic memory, …)
 * at the point a consumer appears.
 */
import { rerank } from 'ai'
import { getWorkersAI } from './provider.ts'
import { assertWorkersAiEnabled } from './workers-ai-flag.ts'

/** A catalog entry for one Workers AI reranker model. */
export interface RerankerModelInfo {
	/** Stable slug — the wire identifier. */
	value: string
	label: string
	description: string
	/** Human-readable provider name. */
	provider: string
	/** Lowercase provider ID (logo slug convention). */
	providerId: string
	/** The Workers AI model id passed to `workersAI.reranking(...)`. */
	modelId: string
	/** Max context tokens per query/context pair. */
	maxContextTokens: number
	/** USD per 1M input tokens. */
	inputPrice: number
}

export const RERANKER_MODELS: RerankerModelInfo[] = [
	{
		value: 'siora-cf-bge-reranker-base',
		label: 'BGE Reranker Base',
		description: 'BAAI cross-encoder reranker — returns a relevance score per query/passage pair',
		provider: 'BAAI',
		providerId: 'baai',
		modelId: '@cf/baai/bge-reranker-base',
		maxContextTokens: 512,
		inputPrice: 0.00311,
	},
]

export function getRerankerBySlug(
	slug: string | null | undefined,
): RerankerModelInfo | undefined {
	if (!slug) return undefined
	return RERANKER_MODELS.find((m) => m.value === slug)
}

export function getRerankerOrDefault(slug: string | null | undefined): RerankerModelInfo {
	return getRerankerBySlug(slug) ?? RERANKER_MODELS[0]
}

/** Default reranker model — BGE Reranker Base. */
export const DEFAULT_RERANKER_MODEL = 'siora-cf-bge-reranker-base'

/** One reranked document, in descending relevance order. */
export interface RerankDocument {
	/** Position in the original documents array. */
	originalIndex: number
	/** Relevance score (higher = more relevant). */
	score: number
	/** The document text. */
	document: string
}

export interface RerankOptions {
	slug?: string | null
	/** Only return the top N results (CF `top_k`). */
	topN?: number
	abortSignal?: AbortSignal
}

/**
 * Reranks documents against a query with a cross-encoder, ordered by
 * descending relevance. Uses the AI SDK `rerank` with the Workers AI provider.
 * Returns an empty array when there are no documents.
 */
export async function rerankDocuments(
	query: string,
	documents: string[],
	options?: RerankOptions,
): Promise<RerankDocument[]> {
	if (documents.length === 0) return []
	// Reranking is a Workers AI bill — same hard flag as chat.
	assertWorkersAiEnabled('rerankDocuments')
	const info = getRerankerOrDefault(options?.slug)
	const workersAI = await getWorkersAI()
	// `rerank`'s generics key off a concrete reranking model; the Workers AI
	// provider's model is a distinct impl, so it's passed through an untyped door.
	const model = workersAI.reranking(info.modelId) as never

	const { ranking } = await rerank({
		model,
		query,
		documents,
		...(options?.topN !== undefined ? { topN: options.topN } : {}),
		...(options?.abortSignal ? { abortSignal: options.abortSignal } : {}),
	})

	return ranking.map((r) => ({
		originalIndex: r.originalIndex,
		score: r.score,
		document: typeof r.document === 'string' ? r.document : String(r.document),
	}))
}