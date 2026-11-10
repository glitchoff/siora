import { describe, expect, it } from "vitest";
import { toSioraModel } from "./byok.ts";

/**
 * `toSioraModel` is the single place a user's registered row becomes something
 * the picker and the composer understand. The invariants below are the ones the
 * rest of the app relies on — especially `tier: 'free'` and the `byok:` slug.
 */

const row = {
	id: "row-1",
	name: "",
	modelId: "llama-3.3-70b-versatile",
	provider: "groq",
};

describe("toSioraModel", () => {
	it("always emits a byok: slug built from the row id", () => {
		expect(toSioraModel(row).value).toBe("byok:row-1");
	});

	it("is never tier-gated, because the user pays for it directly", () => {
		expect(toSioraModel(row).tier).toBe("free");
	});

	it("surfaces the provider model id so the UI can show the real name", () => {
		expect(toSioraModel(row).modelId).toBe("llama-3.3-70b-versatile");
	});

	it("prefers the user-chosen name, then the catalog name, then the model id", () => {
		expect(toSioraModel({ ...row, name: "My Fast One" }).label).toBe(
			"My Fast One",
		);
		const catalogNamed = toSioraModel(row);
		expect(catalogNamed.label).toBeTruthy();
		expect(catalogNamed.label).not.toBe("");

		const unknownModel = toSioraModel({ ...row, modelId: "not-in-catalog" });
		expect(unknownModel.label).toBe("not-in-catalog");
	});

	it("uses the provider display name, falling back to the raw id", () => {
		expect(toSioraModel(row).provider).toBe("Groq");
		expect(toSioraModel({ ...row, provider: "mystery" }).provider).toBe(
			"mystery",
		);
	});

	it("caps maxTokens at 8192 whatever the model advertises", () => {
		for (const provider of ["groq", "openai", "anthropic", "google"]) {
			expect(
				toSioraModel({ ...row, provider }).defaults.maxTokens,
			).toBeLessThanOrEqual(8192);
		}
	});

	it("fills sane defaults when the model is not in the catalog", () => {
		const m = toSioraModel({ ...row, provider: "mystery", modelId: "gone" });
		expect(m.defaults.maxTokens).toBe(8192);
		expect(m.defaults.contextWindow).toBe(128000);
		expect(m.pricing).toEqual({ input: 0, output: 0 });
		expect(m.capabilities.toolCalling).toBe(true);
	});

	it("carries the provider price as information, never as a Siora charge", () => {
		// Pick a real catalog entry that publishes a cost.
		const withCost = { ...row, provider: "openai", modelId: "gpt-4o" };
		const m = toSioraModel(withCost);
		expect(typeof m.pricing.input).toBe("number");
		expect(typeof m.pricing.output).toBe("number");
	});

	it("never leaks a key or the encrypted payload into the rendered model", () => {
		const serialized = JSON.stringify(toSioraModel(row));
		expect(serialized).not.toMatch(/apiKey|ciphertext|"iv"/);
	});
});
