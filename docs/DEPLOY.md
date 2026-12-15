# Deploy guide — self-hosting Siora on Cloudflare

One Worker, one `wrangler deploy`. This walks from an empty Cloudflare
account to a running instance.

## 0. Prerequisites

- A Cloudflare account (Workers Paid plan recommended — Durable Objects,
  Queues, and Containers need it)
- Node 24 + pnpm
- A Neon Postgres database (or any Postgres reachable over HTTP — see the
  Hyperdrive note in step 2)
- Wrangler authenticated: `npx wrangler login`, or set
  `CLOUDFLARE_API_TOKEN` (required in non-interactive shells — the login
  OAuth callback can't complete without a TTY)

## 1. Clone and install

```bash
git clone https://github.com/glitchoff/siora.git
cd siora
pnpm install
cp .env.example .env.local
```

## 2. Create the Cloudflare resources

```bash
# R2 bucket (sandbox file mounts + skill artifacts)
npx wrangler r2 bucket create siora-bucket

# Queues (scheduled agents: producer + consumer, names must match wrangler.jsonc)
npx wrangler queues create scheduled-agents
npx wrangler queues create scheduled-agents-dlq
```

Durable Objects, Containers, Workers AI, and Email Sending are declared in
`wrangler.jsonc` and provisioned by the deploy — no CLI step needed.

**Hyperdrive:** create a config pointing at your Postgres and put its id in
`wrangler.jsonc` (`hyperdrive[0].id`, currently a zero placeholder):

```bash
npx wrangler hyperdrive create siora-hyperdrive \
  --connection-string "postgres://user:pass@host:5432/dbname?sslmode=require"
```

Note: the app reads `DATABASE_URL ?? NEON_DB_URL` first and only falls back
to Hyperdrive — for Neon, setting `NEON_DB_URL` as a secret is enough and
Hyperdrive can stay unused.

## 3. Configure env

Minimum viable `.env.local` (see `.env.example` for everything):

```bash
DATABASE_URL=postgres://...        # or NEON_DB_URL
BETTER_AUTH_SECRET=<32+ random chars>
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
ADMIN_EMAIL=you@example.com
VITE_PUBLIC_ADMIN_EMAILS=you@example.com
MASTER_KEY=<32+ random chars, for encrypted connector credentials>
```

Then adapt `wrangler.jsonc` to your deployment:

- `vars.VITE_PUBLIC_APP_URL` → your domain
- `vars.R2_BUCKET_NAME` → your bucket; `r2_buckets[0].bucket_name` likewise
- `vars.GOOGLE_CLIENT_ID` / `GITHUB_CLIENT_ID` → your OAuth apps
- `send_email.allowed_sender_addresses` → addresses on your verified domain
- `hyperdrive[0].id` → your config id (or remove the block if using `NEON_DB_URL`)
- Worker `name` → whatever you like

Also update the domain defaults: search the repo for `sioralabs.com`
(`src/lib/seo.ts`, `src/lib/auth.ts` fallback + `allowedHosts`/
`trustedOrigins`, `src/lib/email.ts`) and replace with your domain. In
`allowedHosts`, local hosts must include the port (`localhost:3000`, not
`localhost`) or better-auth silently falls back to production.

Register OAuth callbacks with Google/GitHub:
`https://<your-host>/api/auth/callback/google` (and `github`).

## 4. Database

```bash
pnpm db:migrate     # apply migrations in src/drizzle/
# or, for a fresh DB: pnpm db:push
```

## 5. Production secrets

Use the Wrangler CLI with a JSON file — never commit secrets, and on Windows
never pipe them (`$val | wrangler secret put` appends `\r\n` to the value):

```bash
# secrets.json (gitignored — delete after use)
{
  "BETTER_AUTH_SECRET": "...",
  "NEON_DB_URL": "...",
  "MASTER_KEY": "...",
  "ADMIN_EMAIL": "you@example.com"
}
npx wrangler secret bulk secrets.json
```

Add provider keys the same way (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`,
`AWS_BEARER_TOKEN_BEDROCK`, Dodo keys if you enable billing, …). Anything not
set simply disables its feature.

## 6. Build and deploy

```bash
pnpm build            # must log: [prerender] Prerendered N pages
npx wrangler deploy
```

`pnpm deploy:workers` does both. Build needs `NODE_ENV=production` at the
process level (the script sets it via cross-env — don't remove that).

First deploy builds the sandbox container image, which can take several
minutes; subsequent deploys reuse layers.

## 7. Verify

- [ ] Build log shows `[prerender] Prerendered N pages` (exit 0 alone proves nothing)
- [ ] `https://<your-host>/api/me` responds (anon user JSON, not a 500)
- [ ] Sign in with Google/GitHub — callback lands back on your host
- [ ] `/admin` opens for your `ADMIN_EMAIL` account
- [ ] Send one chat message with a hosted or BYOK model
- [ ] `npx wrangler tail` is clean (check `scriptVersion.id` if you see errors from an old deploy)

## Optional features

| Feature | Needs |
|---|---|
| Hosted chat models | Provider keys (`OPENAI_API_KEY`, Bedrock token, …) — or leave off and use BYOK only |
| Billing (credits/Pro) | Dodo keys + product ids in `wrangler.jsonc` vars |
| MCP OAuth state | `REDIS_URL` / `REDIS_API_KEY` (Upstash) — degrades to cookie state without |
| Email sending | Cloudflare Email Sending on your domain + `EMAIL_FROM` |
| PostHog analytics | `VITE_PUBLIC_POSTHOG_KEY` / `VITE_PUBLIC_POSTHOG_HOST` |
| Skills seeding | R2 credentials in `.env.local`, then `pnpm seed:skills` |

## Local development notes

- `pnpm dev` runs on port 3000. Sandbox containers are disabled locally
  (`dev.enable_containers: false` in `wrangler.jsonc`) — sandbox tools are
  only testable on a deployed Worker.
- Restart the dev server after adding/removing route files.
