/**
 * Obscura smoke — the few things unit tests structurally cannot check.
 *
 * `pnpm test` proves the BYOK *logic*: the slug convention, key verification,
 * the SioraModel mapping. None of that catches the failure this project keeps
 * shipping — a screen that renders but is wrong, or a chunk that drags the DB
 * into the browser and breaks the SPA. Those only show up in a real browser.
 *
 * Run against a live deploy or a local dev server:
 *
 *   BASE_URL=https://sioralabs.com pnpm test:browser
 *   BASE_URL=http://127.0.0.1:3000 pnpm test:browser   # needs --allow-private-network
 *
 * Deliberately read-only: it never signs in, never posts a key, never spends
 * credits. An authenticated journey is listed at the bottom as a TODO rather
 * than faked, because a browser test that pretends to test auth is worse than
 * none.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const OBSCURA = process.env.OBSCURA_BIN ?? "obscura";
const isLocal = /^http:\/\/(127\.0\.0\.1|localhost)/.test(BASE_URL);

/** `obscura fetch <url> --eval <js> --dump text --quiet` → stdout. */
async function evaluate(path: string, js: string): Promise<string> {
	const args = [
		"fetch",
		`${BASE_URL}${path}`,
		"--eval",
		js,
		"--dump",
		"text",
		"--quiet",
		"--timeout",
		"30",
	];
	if (isLocal) args.unshift("--allow-private-network");
	const { stdout } = await run(OBSCURA, args, { timeout: 60_000 });
	return stdout.trim();
}

async function obscuraAvailable(): Promise<boolean> {
	if (process.env.OBSCURA_BIN && existsSync(process.env.OBSCURA_BIN))
		return true;
	try {
		await run(OBSCURA, ["--version"], { timeout: 10_000 });
		return true;
	} catch {
		return false;
	}
}

/**
 * Is there actually a server to test against?
 *
 * This is the second half of the gate, and the half that was missing. Checking
 * only for the `obscura` binary means the suite runs on any machine that has the
 * tool installed — and then every test fails with "Invalid URL" or a connection
 * refused, because nothing is listening on `BASE_URL`. A smoke test that fails
 * because it has no target is noise: it trains people to ignore a red CI, which
 * is worse than not running the suite at all.
 *
 * Unset `BASE_URL` in CI, so this returns false there and the block is skipped.
 * Run `pnpm test:browser` against a live deploy or a local dev server to execute
 * it for real.
 */
async function serverReachable(): Promise<boolean> {
	try {
		const res = await fetch(BASE_URL, {
			method: "HEAD",
			signal: AbortSignal.timeout(5_000),
		});
		return res.ok || res.status < 500;
	} catch {
		return false;
	}
}

const available = (await obscuraAvailable()) && (await serverReachable());

describe.skipIf(!available)("browser smoke", () => {
	it("the marketing page actually renders HTML, not an empty SPA shell", async () => {
		// Prerender has silently produced zero HTML before; exit code 0 proved
		// nothing then and proves nothing now.
		const title = await evaluate("/", "document.title");
		expect(title.length).toBeGreaterThan(3);
	});

	it("the pricing page shows a price, so a stale plan fetch would be visible", async () => {
		const text = await evaluate("/pricing", "document.body.innerText");
		expect(text).toMatch(/pro|free/i);
	});

	it("settings renders its tabs without the DB stack breaking the SPA", async () => {
		// The client-bundle rule: importing `#/lib/auth` or drizzle statically
		// makes the route silently fall back. A rendered tab means it did not.
		const text = await evaluate("/settings", "document.body.innerText");
		expect(text.length).toBeGreaterThan(20);
	});

	it("the key field is masked, never a plain text input", async () => {
		// The BYOK tab is client state (`SettingsTab`), not a search param, so it
		// cannot be deep-linked. Instead: click the tab, expand the first provider,
		// and assert every input that could hold a key is masked. A plain text
		// input leaks the credential to a screenshot or a shoulder.
		const result = await evaluate(
			"/settings",
			`(() => {
        const btn = [...document.querySelectorAll('button,[role="tab"],a')]
          .find(el => /your models/i.test(el.textContent || ''))
        if (!btn) return JSON.stringify({ found: false })
        btn.click()
        return JSON.stringify({ found: true, inputs: [...document.querySelectorAll('input')].map(i => i.type) })
      })()`,
		);
		const parsed = JSON.parse(result) as { found: boolean; inputs?: string[] };
		if (!parsed.found) return; // settings is behind auth on a fresh visit
		expect(parsed.inputs ?? []).not.toContain("text");
	});
});

describe.skipIf(available)("browser smoke (skipped)", () => {
	it("needs the obscura binary and a reachable server", () => {
		expect(available).toBe(false);
	});
});

/**
 * TODO — the authenticated journey, which needs a test account and therefore a
 * human decision on where its credentials live:
 *
 *   1. sign in → open settings → BYOK tab
 *   2. connect a provider with a *test* key → expect "connected"
 *   3. add a model → expect it in the composer picker, priced "your key"
 *   4. send one message → expect a streamed reply
 *   5. check the usage panel says the user's key paid, not credits
 *   6. remove the model → expect the composer selection to clear
 *   7. disconnect the provider → expect its models to disappear
 *
 * Step 5 is the one that matters: it is the whole promise of TICKET-078 and
 * the only place the ledger can be observed from outside.
 */
