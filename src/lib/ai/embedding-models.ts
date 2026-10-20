/**
 * Embedding-model catalog + resolution.
 *
 * One self-contained module: the catalog (what a picker/gate would show) plus
 * ready-to-use `embedText` / `embedTexts` helpers backed by the AI SDK
 * (`embed` / `embedMany`) and the shared Workers AI provider (see `provider.ts`).
 * Import it directly from agents or server code.
 *
 * Pricing is Cloudflare's published USD per 1M *input* tokens (embedding
 * models bill input only — their output is a fixed-size vector).
 *
 * NOTE: this module is infra-only for now — nothing in chat/tools/billing
 * consumes it yet. Wire it into a caller (vector search, semantic memory, …)
 * at the point a consumer appears.
 */

import type { EmbeddingModel } from "ai";
import { embed, embedMany } from "ai";
import { getWorkersAI } from "./provider.ts";

/** A catalog entry for one Workers AI embedding model. */
export interface EmbeddingModelInfo {
	/** Stable slug — the wire identifier. */
	value: string;
	label: string;
	description: string;
	/** Human-readable provider name, e.g. "BAAI", "Google". */
	provider: string;
	/** Lowercase provider ID, matching the logo slug convention. */
	providerId: string;
	/** The Workers AI model id passed to `workersAI.embedding(...)`. */
	modelId: string;
	/** Vector dimensions produced by the model. */
	dimensions: number;
	/** Max input tokens per item. */
	maxInputTokens: number;
	/** USD per 1M input tokens. */
	inputPrice: number;
	/** EmbeddingGemma is beta on Workers AI. */
	beta?: boolean;
}

export const EMBEDDING_MODELS: EmbeddingModelInfo[] = [
	{
		value: "siora-cf-bge-base-en-v1.5",
		label: "BGE Base (EN)",
		description: "BAAI base embedding model, 768-dim",
		provider: "BAAI",
		providerId: "baai",
		modelId: "@cf/baai/bge-base-en-v1.5",
		dimensions: 768,
		maxInputTokens: 512,
		inputPrice: 0.0666,
	},
	{
		value: "siora-cf-bge-small-en-v1.5",
		label: "BGE Small (EN)",
		description: "BAAI small embedding model, 384-dim",
		provider: "BAAI",
		providerId: "baai",
		modelId: "@cf/baai/bge-small-en-v1.5",
		dimensions: 384,
		maxInputTokens: 512,
		inputPrice: 0.02,
	},
	{
		value: "siora-cf-bge-large-en-v1.5",
		label: "BGE Large (EN)",
		description: "BAAI large embedding model, 1024-dim",
		provider: "BAAI",
		providerId: "baai",
		modelId: "@cf/baai/bge-large-en-v1.5",
		dimensions: 1024,
		maxInputTokens: 512,
		inputPrice: 0.204,
	},
	{
		value: "siora-cf-bge-m3",
		label: "BGE M3",
		description: "Multilingual multi-granularity embeddings, 1024-dim",
		provider: "BAAI",
		providerId: "baai",
		modelId: "@cf/baai/bge-m3",
		dimensions: 1024,
		maxInputTokens: 8192,
		inputPrice: 0.0118,
	},
	{
		value: "siora-cf-qwen3-embedding-0.6b",
		label: "Qwen3 Embedding 0.6B",
		description: "Qwen multilingual embedding model, 1024-dim",
		provider: "Qwen",
		providerId: "qwen",
		modelId: "@cf/qwen/qwen3-embedding-0.6b",
		dimensions: 1024,
		maxInputTokens: 8192,
		inputPrice: 0.012,
	},
	{
		value: "siora-cf-embeddinggemma-300m",
		label: "EmbeddingGemma 300M",
		description: "Google EmbeddingGemma, 768-dim (beta)",
		provider: "Google",
		providerId: "google",
		modelId: "@cf/google/embeddinggemma-300m",
		dimensions: 768,
		maxInputTokens: 8192,
		inputPrice: 0,
		beta: true,
	},
];

export function getEmbeddingModelBySlug(
	slug: string | null | undefined,
): EmbeddingModelInfo | undefined {
	if (!slug) return undefined;
	return EMBEDDING_MODELS.find((m) => m.value === slug);
}

export function getEmbeddingModelOrDefault(
	slug: string | null | undefined,
): EmbeddingModelInfo {
	return getEmbeddingModelBySlug(slug) ?? EMBEDDING_MODELS[0];
}

/** Default embedding model — BGE Base (768-dim, the common default). */
export const DEFAULT_EMBEDDING_MODEL = "siora-cf-bge-base-en-v1.5";

/**
 * Returns an AI SDK embedding model instance for the given slug (or the
 * default). Use with `embed` / `embedMany`.
 */
export async function getEmbeddingModel(
	slug?: string | null,
): Promise<EmbeddingModel> {
	const info = getEmbeddingModelOrDefault(slug);
	const workersAI = await getWorkersAI();
	return workersAI.embedding(info.modelId);
}

/** Embed a single value into a vector. */
export async function embedText(
	value: string,
	slug?: string | null,
): Promise<number[]> {
	const model = await getEmbeddingModel(slug);
	const { embedding } = await embed({ model, value });
	return embedding;
}

/** Embed many values (batch). Returns vectors in input order. */
export async function embedTexts(
	values: string[],
	slug?: string | null,
): Promise<number[][]> {
	if (values.length === 0) return [];
	const model = await getEmbeddingModel(slug);
	const { embeddings } = await embedMany({ model, values });
	return embeddings;
}
