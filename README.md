# Siora AI

Live at [sioralabs.com](https://sioralabs.com).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/glitchoff/siora)

The button clones this repo into your GitHub account, provisions the
Cloudflare resources from `wrangler.jsonc`, and asks for the required
secrets listed in `.dev.vars.example`. You still need to run migrations
and register your OAuth callbacks afterwards; see
[`docs/DEPLOY.md`](docs/DEPLOY.md).

Siora is a chat workspace built around persistent agents. You can chat with
many models, including models on your own API keys, connect tools over MCP,
schedule agents to run on a cron, and publish conversations as shareable
pages. The whole app ships as a single Cloudflare Worker.

## Features

- Streaming chat. One Durable Object per thread. Messages stream over a
  WebSocket and can be replayed after a reload or picked up in another tab.
- Bring your own key (BYOK). Connect provider keys and register your own
  models. Those tokens never go through Siora billing.
- Modes and agents. A mode is a persona with a tool budget and a default
  model. Council mode sends the same prompt to several models and has one
  of them write the final answer.
- MCP connectors. A catalogue of 90+ connectors with managed and generic
  OAuth, lazy tool loading, MCP Apps in sandboxed iframes, and approval or
  elicitation prompts mid-task.
- Sandbox. Each thread gets a Linux container (Node and Python, plus a
  headless browser) with file tools and background tasks.
- Scheduled agents. Runs go cron, then queue, then a headless chat turn.
  Results can be delivered to chat, Telegram, Slack, or a webhook.
- Memory. A short user portrait is kept in the database and injected into
  prompts. A settings toggle turns it off.
- Billing. Hosted models use fiat-backed credits. Each step reserves the
  worst-case cost, settles against the usage the provider reports, and
  refunds the difference. Top-ups and a Pro subscription are handled by Dodo.
- Publishing. A published thread is a versioned snapshot at `/s/<slug>`,
  rendered server-side so search engines can index it.

## Engineering highlights

I built this solo: product, architecture, billing, and infra.

Streaming was the first hard part. Rather than an SSE library, each thread
runs in its own Durable Object and fans chunks out over a WebSocket. The
socket attaches before the request starts, replay is paced per socket, and
the Durable Object hibernates when idle, so quiet threads cost almost
nothing.

Billing is per-step reserve, settle, refund. Provider usage is only known
after a step finishes, so the reserve has to cover the worst case, and
aborts have to refund whatever is still outstanding. Every balance change
writes a ledger row, and webhook grants are idempotent, which kept the
money side boring in the good way. I tested it against live payments.

Code mode runs QuickJS inside the Worker. The model writes one program
that calls host tools, and the runtime batches independent calls together.
This took some probing to get right: workerd cannot compile WASM at
runtime, but it can instantiate a module that was compiled at build time
and imported as bytes.

The sandbox is a per-thread container behind a Durable Object RPC session.
It has Node, Python, and a headless browser agent for reading real pages.
Background tasks run detached and report back into the chat when they finish.

MCP support covers the catalogue, OAuth (managed, then CIMD, then the older
discovery flow), lazy tool injection so a long tool list does not blow the
prompt, and elicitation requests sent over the thread's WebSocket. The
client records which protocol generation a server negotiated and refuses to
silently downgrade.

Schedules claim their run with an atomic database update before anything
executes. Getting that wrong caused a real bug where a due schedule fired
on every cron tick. Runs now advance from the claim time, charge one flat
credit on completion, and charge nothing when they skip or fail.

The repo has 305+ commits on `master`. Stack-wise it is TanStack Start on
Cloudflare Workers, Neon Postgres through Drizzle, and better-auth. One
Worker, one `wrangler deploy`.

## Tech stack

- TanStack Start on Vite 8. Marketing pages and the blog prerender;
  app routes are a client-rendered SPA.
- React 19, Tailwind CSS v4, shadcn/Base UI components, Biome.
- Cloudflare Workers, Durable Objects, Queues, Containers, and R2.
- Neon Postgres via Drizzle ORM. better-auth for auth. Redis is optional
  and only holds MCP OAuth state.

## Getting started

```bash
pnpm install
cp .env.example .env.local   # fill in the values you need
pnpm dev                     # http://localhost:3000
```

Local dev needs a Neon connection string in `.env.local` (`DATABASE_URL` or
`NEON_DB_URL`). Everything else is optional. A feature whose key is missing
stays hidden or fails with a clear error instead of crashing the app.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server on port 3000 |
| `pnpm build` | Production build. Check the log for `[prerender] Prerendered N pages`; exit 0 alone does not mean prerendering ran |
| `pnpm test` | Vitest suite |
| `npx tsc --noEmit` | Typecheck |
| `pnpm lint` / `pnpm format` / `pnpm check` | Biome |
| `pnpm deploy:workers` | Build, then `wrangler deploy` |

GitHub Actions runs the typecheck on every push to `master` and every
pull request (`.github/workflows/ci.yml`).

## Environment

`.env.example` lists every variable the code reads. A few rules are worth
knowing before you deploy:

Secrets (API keys, `BETTER_AUTH_SECRET`, webhook secrets) belong in
`.env.local` locally and in Wrangler secrets in production. Never put them
in `wrangler.jsonc`. On Windows, do not pipe a secret into
`wrangler secret put`, because PowerShell appends `\r\n` to the value. Use
`wrangler secret bulk` with a JSON file instead.

Public values (`VITE_PUBLIC_*`, product ids, client ids) go in
`wrangler.jsonc` under `vars`. Be aware that `wrangler deploy` treats that
file as the truth for vars and deletes dashboard-only ones.

Admin access comes from the environment. Set `ADMIN_EMAIL` (comma
separated) for the server-side gate and `VITE_PUBLIC_ADMIN_EMAILS` (the
same list) for the client-side hint. No admin address is hardcoded.

## Deploy

One Worker. Build, then deploy:

```bash
pnpm build
npx wrangler deploy
```

[`docs/DEPLOY.md`](docs/DEPLOY.md) has the full walkthrough: creating the
Cloudflare resources, migrations, secrets, and a short verification list
for after the first deploy.

Two things that bite people. `BETTER_AUTH_URL` is deliberately not set.
Better-auth resolves the base URL from the request host using
`allowedHosts` and `trustedOrigins` in `src/lib/auth.ts`, and local hosts
need their port (`localhost:3000`). Production also needs `NEON_DB_URL` as
a Worker secret, or every database-backed route returns a bare 500.

## Self-hosting

This repo is the whole app, so you can run your own instance on Cloudflare:

1. Create the infra: a Neon Postgres database, an R2 bucket, a Hyperdrive
   config, the `scheduled-agents` queue (plus its dead letter queue), and
   the Sandbox container class, which is already declared in
   `wrangler.jsonc`.
2. Fill in `.env.local` from `.env.example`. The minimum is
   `DATABASE_URL` or `NEON_DB_URL`, `BETTER_AUTH_SECRET` (32+ characters),
   `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAIL` and
   `VITE_PUBLIC_ADMIN_EMAILS` with your own address, and `MASTER_KEY`.
3. Run the migrations with `pnpm db:migrate`, or `pnpm db:push` against a
   fresh database.
4. Replace the deployment-specific values in `wrangler.jsonc`: your domain
   in `VITE_PUBLIC_APP_URL`, your R2 bucket, sender addresses on your own
   domain under `send_email`, your Hyperdrive config id, and your own
   Google and GitHub OAuth client ids. The auth hosts in `src/lib/auth.ts`
   need the same treatment.
5. Register the OAuth callback URLs with your providers:
   `https://<your-host>/api/auth/callback/{google,github}`.
6. Set production secrets with the Wrangler CLI. Do not commit them, and
   on Windows do not pipe them; use a JSON file with
   `wrangler secret bulk`. At minimum: `BETTER_AUTH_SECRET`, `NEON_DB_URL`,
   `MASTER_KEY`, `ADMIN_EMAIL`, plus whichever provider keys you enable.
7. Run `pnpm build && npx wrangler deploy`.

A few defaults still point at sioralabs.com (`src/lib/seo.ts`, the auth
fallback in `src/lib/auth.ts`, email templates). Search for
`sioralabs.com` and replace it with your domain.

Billing through Dodo is optional. Leave its variables unset and hosted
model billing stays off. BYOK works either way.

Workers AI models sit behind a kill switch in `src/lib/ai/provider.ts`.
The catalogue entries are kept in the file so they can be flipped back on;
a self-hosted instance usually runs on BYOK or Bedrock keys instead.

## Licence

MIT. See [LICENSE](LICENSE). © 2026 Abhay Kumar.
