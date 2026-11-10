import { describe, expect, it } from "vitest";
import {
	BYOK_PREFIX,
	byokRowIdFromSlug,
	byokSlugFor,
	isByokSlug,
	loadModelsFor,
	loadProviderModels,
	providerSummaries,
} from "./byok-catalog.ts";

describe("slug convention", () => {
	it("round-trips a row id through slug and back", () => {
		const id = "a1b2c3d4-0000-4000-8000-123456789abc";
		expect(byokSlugFor(id)).toBe(`byok:${id}`);
		expect(byokRowIdFromSlug(byokSlugFor(id))).toBe(id);
	});

	it("prefixes with the constant provider.ts and billing key off", () => {
		expect(BYOK_PREFIX).toBe("byok:");
		expect(byokSlugFor("x").startsWith(BYOK_PREFIX)).toBe(true);
	});

	it("isByokSlug is false for hosted slugs, null and undefined", () => {
		expect(isByokSlug("siora-cf-llama-3-8b")).toBe(false);
		expect(isByokSlug("")).toBe(false);
		expect(isByokSlug(null)).toBe(false);
		expect(isByokSlug(undefined)).toBe(false);
	});

	it("isByokSlug is true for a byok slug", () => {
		expect(isByokSlug("byok:abc")).toBe(true);
	});

	it('does not treat a hosted slug that merely contains "byok" as BYOK', () => {
		// Only the leading prefix counts — a substring match would let a hosted
		// model slip past the ledger.
		expect(isByokSlug("hosted-byok:x")).toBe(false);
	});
});

/** Kinds whose SDK is called directly, so the catalog carries no base URL. */
const SDK_KINDS = new Set(["openai", "anthropic", "google"]);

describe("provider catalog", () => {
	it("summaries are non-empty and carry no model payload", () => {
		expect(providerSummaries.length).toBeGreaterThan(0);
		for (const p of providerSummaries) {
			expect(p.id).toBeTruthy();
			expect(p.name).toBeTruthy();
			expect(p.kind).toBeTruthy();
			expect(p.modelCount).toBeGreaterThan(0);
			// The heavy list must not leak into the statically-imported summary.
			expect(p).not.toHaveProperty("models");
		}
	});

	it("only OpenAI-compatible providers carry a base URL", () => {
		// `byok.ts#buildProviderClient` ignores `api` for the three native SDKs,
		// which is why those entries are generated with an empty string.
		for (const p of providerSummaries) {
			if (p.kind === "openai-compatible") {
				expect(
					p.api,
					`${p.id} is openai-compatible but has no base URL`,
				).toMatch(/^https:\/\//);
			} else {
				expect(SDK_KINDS.has(p.kind), `unexpected kind ${p.kind}`).toBe(true);
				expect(p.api).toBe("");
			}
		}
	});

	it("Cloudflare is the only provider that needs an account id in its URL", () => {
		const placeholder = "${" + "accountId}";
		const withAccountId = providerSummaries.filter((p) =>
			p.api.includes(placeholder),
		);
		expect(withAccountId.map((p) => p.id)).toEqual(["cloudflare-workers-ai"]);
	});

	it("every summary modelCount matches its lazily-loaded model list", async () => {
		const all = await loadProviderModels();
		for (const p of providerSummaries) {
			expect(all[p.id], `missing models for ${p.id}`).toBeDefined();
			expect(all[p.id].length).toBe(p.modelCount);
		}
	});

	it("loadModelsFor returns [] for an unknown provider instead of throwing", async () => {
		await expect(loadModelsFor("not-a-provider")).resolves.toEqual([]);
	});

	it("model entries are shaped the way toSioraModel reads them", async () => {
		const models = await loadModelsFor(providerSummaries[0].id);
		for (const m of models) {
			expect(typeof m.id).toBe("string");
			expect(m.id.length).toBeGreaterThan(0);
			expect(typeof m.context).toBe("number");
			expect(typeof m.maxOutput).toBe("number");
			expect(typeof m.toolCalling).toBe("boolean");
			if (m.cost) {
				expect(typeof m.cost.input).toBe("number");
				expect(typeof m.cost.output).toBe("number");
			}
		}
	});
});
