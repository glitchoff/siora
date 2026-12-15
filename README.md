# Siora AI

An AI chat workspace with persistent agents: chat with many models (including
your own keys), connect tools over MCP, schedule agents to run on a cron, and
share published conversations. Built as a single Cloudflare Worker.

## Features

- **Streaming chat** — one Durable Object per thread, WebSocket streaming with
  replay/resume across reloads and tabs.
- **Bring your own key (BYOK)** — connect your own provider keys and register
  your own models; your tokens never touch Siora's billing.
- **Modes & agents** — personas with tool budgets and default models, plus a
  model council mode (several models answer, one synthesizes).
- **MCP connectors** — a catalogue of 90+ connectors with managed/generic
  OAuth, lazy tool loading, MCP Apps rendering, and elicitation/approval flows.
- **Sandbox** — per-thread container (Node/Python, headless browser) with file
  tools and background tasks.
- **Scheduled agents** — cron → queue → headless run, with delivery to chat,
  Telegram, Slack, or webhooks.
- **Memory** — a user portrait injected into prompts, gated by a settings toggle.
- **Billing** — fiat-backed credits with per-step reserve/settle/refund,
  PAYG top-ups and a Pro subscription (hosted models). BYOK skips billing.
- **Publishing** — versioned, indexable snapshot pages for shared threads.

## Engineering highlights

Built solo, end to end — product, architecture, billing, and infra:

- **Hand-rolled real-time streaming** — one Durable Object per thread,
  WebSocket fan-out with paced replay, resume-after-reload, and multi-tab
  sync. No SSE library on the hot path; hibernation-aware so idle threads
  cost ~nothing.
- **A billing engine that can't double-charge** — per-step reserve → settle →
  refund against provider-reported usage, atomic balance updates with a
  full ledger trail, idempotent webhooks, and abort-safe stranded-reserve
  refunds. Tested against live payments.
- **QuickJS code mode inside the Worker** — the model writes one program that
  calls host tools in parallel batches, with handle-hygiene and CPU/memory
  limits. (workerd can't *compile* WASM at runtime, but it can instantiate a
  pre-compiled module — that distinction took a probe to find.)
- **Sandbox containers** — per-thread Linux containers (Node/Python, headless
  browser for real page reads) behind a Durable Object RPC session, with
  detached background tasks and terminal-state cards.
- **Full MCP implementation** — catalogue, managed + generic OAuth (CIMD),
  lazy tool injection, MCP Apps in sandboxed iframes with server-side
  re-validation, and mid-task elicitation over WebSocket. Protocol-generation
  aware, no silent downgrades.
- **Scheduled agents that don't refire** — hourly cron → atomic DB claim →
  queue → headless run through the exact same chat pipeline (billing,
  memory, tools), 1 flat credit per run.
- **305+ commits, zero frameworks for the hard parts** — TanStack Start on
  Cloudflare Workers, Neon Postgres, Drizzle, better-auth. One Worker, one
  `wrangler deploy`.

## Tech stack

- TanStack Start (SSR/prerendered marketing + blog, SPA app routes) on Vite 8
- React 19, Tailwind CSS v4, shadcn/Base UI components, Biome
- Cloudflare Workers + Durable Objects + Queues + Containers + R2 (one Worker,
  one `wrangler deploy`)
- Neon Postgres via Drizzle ORM; better-auth; Redis (optional, MCP OAuth state)

## Getting started

```bash
pnpm install
cp .env.example .env.local   # fill in the values you need
pnpm dev                     # http://localhost:3000
```

Local dev needs a Neon connection string in `.env.local` (`DATABASE_URL` or
`NEON_DB_URL`). Everything else degrades gracefully when unset — features that
need a missing key fail closed or stay hidden, never crash the app.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server on port 3000 |
| `pnpm build` | Production build (check the log for `[prerender] Prerendered N pages` — exit 0 alone proves nothing) |
| `pnpm test` | Vitest suite |
| `npx tsc --noEmit` | Typecheck (the gate) |
| `pnpm lint` / `pnpm format` / `pnpm check` | Biome |
| `pnpm deploy:workers` | Build + `wrangler deploy` |

## Environment

See [`.env.example`](.env.example) for every variable name. Rules that matter:

- **Secrets** (API keys, `BETTER_AUTH_SECRET`, webhook secrets) go in
  `.env.local` locally and `wrangler secret put` / `wrangler secret bulk`
  in production — never in `wrangler.jsonc`. On Windows, don't pipe secrets
  into `wrangler secret put` (PowerShell appends `\r\n`); use
  `wrangler secret bulk` with a JSON file instead.
- **Public vars** (`VITE_PUBLIC_*`, product ids, client ids) go in
  `wrangler.jsonc` under `vars` — note `wrangler deploy` treats that file as
  truth and deletes dashboard-only vars.
- **Admin access** is env-driven: set `ADMIN_EMAIL` (comma-separated, server
  gate) and `VITE_PUBLIC_ADMIN_EMAILS` (build-time client hint, same list).
  No admin address is hardcoded.

## Deploy

One Worker. Build, then deploy:

```bash
pnpm build
npx wrangler deploy
```

`BETTER_AUTH_URL` is deliberately not set — auth resolves its base URL from
the request host (`allowedHosts` + `trustedOrigins` in `src/lib/auth.ts`, host
must include the port locally). Production needs `NEON_DB_URL` as a Worker
secret or DB-backed routes fail.

## Licence

[MIT](LICENSE) © 2026 Abhay Kumar
