import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `testProviderKey` is the gate between "paste a key" and "we store it", so the
 * cases below are the ones that decide whether a real credential gets saved.
 * `fetch` is stubbed — these tests never touch a provider.
 */

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const { testProviderKey } = await import("./byok.ts");

type Call = { url: string; init: RequestInit | undefined };

function call(i: number): Call {
	const [url, init] = fetchMock.mock.calls[i] as [
		string,
		RequestInit | undefined,
	];
	return { url, init };
}

function json(status: number, body: unknown = {}) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

function headersOf(init: RequestInit | undefined): Record<string, string> {
	return (init?.headers ?? {}) as Record<string, string>;
}

beforeEach(() => {
	fetchMock.mockReset();
});

describe("unknown provider", () => {
	it("fails without calling the network", async () => {
		const res = await testProviderKey("not-a-provider", "sk-x");
		expect(res).toEqual({ ok: false, message: "Unknown provider" });
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

describe("OpenAI-compatible providers", () => {
	it("accepts a 200 on /models", async () => {
		fetchMock.mockResolvedValueOnce(json(200, { data: [] }));
		const res = await testProviderKey("groq", "gsk-x");
		expect(res.ok).toBe(true);
		expect(call(0).url).toMatch(/\/models$/);
		expect(headersOf(call(0).init).Authorization).toBe("Bearer gsk-x");
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it("rejects a 401 on /models without falling back", async () => {
		fetchMock.mockResolvedValueOnce(json(401));
		const res = await testProviderKey("groq", "bad");
		expect(res).toEqual({ ok: false, message: "Key rejected by the provider" });
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it("reports a 5xx as a provider response, not a bad key", async () => {
		fetchMock.mockResolvedValueOnce(json(500));
		const res = await testProviderKey("groq", "gsk-x");
		expect(res).toEqual({ ok: false, message: "Provider responded 500" });
	});

	it("falls back to a chat completion when /models answers 405", async () => {
		// Cloudflare Workers AI answers 405 on .../ai/v1/models.
		fetchMock
			.mockResolvedValueOnce(json(405))
			.mockResolvedValueOnce(json(200, { id: "x" }));
		const res = await testProviderKey(
			"cloudflare-workers-ai",
			"cf-token",
			"acct-123",
		);
		expect(res).toEqual({ ok: true, message: "Connected" });
		expect(fetchMock).toHaveBeenCalledTimes(2);

		const probe = call(1);
		expect(probe.url).toMatch(/\/chat\/completions$/);
		expect(probe.init?.method).toBe("POST");
		const body = JSON.parse(String(probe.init?.body));
		expect(body.stream).toBe(false);
		expect(body.max_tokens).toBe(1);
	});

	it("also falls back on 404", async () => {
		fetchMock.mockResolvedValueOnce(json(404)).mockResolvedValueOnce(json(200));
		const res = await testProviderKey("deepseek", "sk-x");
		expect(res.ok).toBe(true);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("treats a 400 from the chat probe as a working credential", async () => {
		// 400 usually means "that model id is not on this account", not "bad key".
		fetchMock.mockResolvedValueOnce(json(405)).mockResolvedValueOnce(json(400));
		const res = await testProviderKey("deepseek", "sk-x");
		expect(res).toEqual({ ok: true, message: "Connected" });
	});

	it("rejects a 401 from the chat probe", async () => {
		fetchMock.mockResolvedValueOnce(json(405)).mockResolvedValueOnce(json(401));
		const res = await testProviderKey("deepseek", "sk-x");
		expect(res).toEqual({ ok: false, message: "Key rejected by the provider" });
	});

	it("reports an unexpected probe status", async () => {
		fetchMock.mockResolvedValueOnce(json(405)).mockResolvedValueOnce(json(429));
		const res = await testProviderKey("deepseek", "sk-x");
		expect(res).toEqual({ ok: false, message: "Provider responded 429" });
	});

	it("requires an account id for Cloudflare and never calls out without one", async () => {
		const res = await testProviderKey("cloudflare-workers-ai", "cf-token");
		expect(res).toEqual({
			ok: false,
			message: "Account ID is required for this provider",
		});
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("substitutes the account id into the base URL", async () => {
		fetchMock.mockResolvedValueOnce(json(200));
		await testProviderKey("cloudflare-workers-ai", "cf-token", "acct-123");
		expect(call(0).url).toContain("/accounts/acct-123/ai/v1/models");
		// biome-ignore lint/suspicious/noTemplateCurlyInString: the literal catalog placeholder
		expect(call(0).url).not.toContain("${accountId}");
	});
});

describe("native SDK providers", () => {
	it("uses x-api-key and anthropic-version for Anthropic, no bearer", async () => {
		fetchMock.mockResolvedValueOnce(json(200));
		const res = await testProviderKey("anthropic", "sk-ant-x");
		expect(res.ok).toBe(true);
		const h = headersOf(call(0).init);
		expect(h["x-api-key"]).toBe("sk-ant-x");
		expect(h["anthropic-version"]).toBe("2023-06-01");
		expect(h.Authorization).toBeUndefined();
		expect(call(0).url).toBe("https://api.anthropic.com/v1/models");
	});

	it("puts the Google key in the query string, not a header", async () => {
		fetchMock.mockResolvedValueOnce(json(200));
		const res = await testProviderKey("google", "AIza-x");
		expect(res.ok).toBe(true);
		expect(call(0).url).toContain("key=AIza-x");
		expect(headersOf(call(0).init).Authorization).toBeUndefined();
	});

	it("uses a bearer token for OpenAI", async () => {
		fetchMock.mockResolvedValueOnce(json(200));
		await testProviderKey("openai", "sk-x");
		expect(call(0).url).toBe("https://api.openai.com/v1/models");
		expect(headersOf(call(0).init).Authorization).toBe("Bearer sk-x");
	});

	it("does not fall back for a native provider on 404", async () => {
		fetchMock.mockResolvedValueOnce(json(404));
		const res = await testProviderKey("anthropic", "sk-ant-x");
		expect(res).toEqual({ ok: false, message: "Provider responded 404" });
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});

describe("network failure", () => {
	it("returns the error message instead of throwing", async () => {
		fetchMock.mockRejectedValueOnce(new Error("getaddrinfo ENOTFOUND"));
		const res = await testProviderKey("groq", "gsk-x");
		expect(res).toEqual({ ok: false, message: "getaddrinfo ENOTFOUND" });
	});

	it("returns a generic message for a non-Error rejection", async () => {
		fetchMock.mockRejectedValueOnce("boom");
		const res = await testProviderKey("groq", "gsk-x");
		expect(res).toEqual({ ok: false, message: "Connection failed" });
	});
});
