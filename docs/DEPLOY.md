# Deploy guide: self-hosting Siora on Cloudflare

The app is one Worker deployed with one `wrangler deploy`. This guide goes
from an empty Cloudflare account to a running instance.

## Prerequisites

- A Cloudflare account. The Workers Paid plan is recommended because
  Durable Objects, Queues, and Containers need it.
- Node 24 and pnpm.
- A Neon Postgres database, or any Postgres reachable over HTTP (see the
  Hyperdrive note in step 2).
- Wrangler authenticated. Run `npx wrangler login`, or set
  `CLOUDFLARE_API_TOKEN`. The token is the only option in a non-interactive
  shell, since the login callback needs a TTY to complete.

## 1. Clone and install

```bash
git clone https://github.com/glitchoff/siora.git
cd siora
pnpm install
cp .env.example .env.local
```

## 2. Create the Cloudflare resources

```bash
# R2 bucket (sandbox file mounts and skill artifacts)
npx wrangler r2 bucket create siora-bucket

# Queues for scheduled agents. The names have to match wrangler.jsonc.
npx wrangler queues create scheduled-agents
npx wrangler queues create scheduled-agents-dlq
```

Durable Objects, Containers, Workers AI, and Email Sending are declared in
`wrangler.jsonc` and provisioned on deploy. No CLI step is needed for them.

For Hyperdrive, create a config that points at your Postgres and put its id
in `wrangler.jsonc` at `hyperdrive[0].id` (it ships as a zero placeholder):

```bash
npx wrangler hyperdrive create siora-hyperdrive \
  --connection-string "postgres://user:pass@host:5432/dbname?sslmode=require"
```

The app reads `DATABASE_URL` first, then `NEON_DB_URL`, and only falls back
to Hyperdrive if neither is set. If you use Neon, setting `NEON_DB_URL` as
a secret is enough and Hyperdrive can stay unused.

## 3. Configure env

A minimal `.env.local` looks like this. `.env.example` lists everything
else.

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

- `vars.VITE_PUBLIC_APP_URL`: your domain
- `vars.R2_BUCKET_NAME` and `r2_buckets[0].bucket_name`: your bucket
- `vars.GOOGLE_CLIENT_ID` and `GITHUB_CLIENT_ID`: your own OAuth apps
- `send_email.allowed_sender_addresses`: addresses on your verified domain
- `hyperdrive[0].id`: your config id, or remove the block if you use `NEON_DB_URL`
- Worker `name`: whatever you want

The domain defaults need the same treatment. Search the repo for
`sioralabs.com` (`src/lib/seo.ts`, the auth fallback plus `allowedHosts`
and `trustedOrigins` in `src/lib/auth.ts`, `src/lib/email.ts`) and replace
it with your domain. In `allowedHosts`, local hosts must include the port
(`localhost:3000`, not `localhost`), otherwise better-auth silently falls
back to the production host and local sign-in breaks in confusing ways.

Register these callback URLs with Google and GitHub:
`https://<your-host>/api/auth/callback/google` and
`https://<your-host>/api/auth/callback/github`.

## 4. Database

```bash
pnpm db:migrate     # apply migrations in src/drizzle/
# or, for a fresh DB: pnpm db:push
```

## 5. Production secrets

Set secrets with the Wrangler CLI and a JSON file. Never commit secrets.
On Windows, never pipe them in: `$val | wrangler secret put` appends
`\r\n` to the stored value, which breaks auth headers downstream.

```bash
# secrets.json (gitignored, delete it after use)
{
  "BETTER_AUTH_SECRET": "...",
  "NEON_DB_URL": "...",
  "MASTER_KEY": "...",
  "ADMIN_EMAIL": "you@example.com"
}
npx wrangler secret bulk secrets.json
```

Add provider keys the same way (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`,
`AWS_BEARER_TOKEN_BEDROCK`, Dodo keys if you enable billing). A variable
that is not set disables its feature instead of crashing the app.

## 6. Build and deploy

```bash
pnpm build            # the log must show: [prerender] Prerendered N pages
npx wrangler deploy
```

`pnpm deploy:workers` runs both steps. The build script sets
`NODE_ENV=production` at the process level through cross-env. Leave that
in place; without it the build emits React's dev JSX runtime and
prerendering crashes.

The first deploy builds the sandbox container image and can take several
minutes. Later deploys reuse the cached layers.

## 7. Verify

- [ ] The build log shows `[prerender] Prerendered N pages`. Exit code 0
      alone does not prove prerendering ran.
- [ ] `https://<your-host>/api/me` returns the anonymous user JSON instead
      of a 500.
- [ ] Sign in with Google or GitHub and confirm the callback lands back
      on your host.
- [ ] `/admin` opens for the account in `ADMIN_EMAIL`.
- [ ] Send one chat message, hosted or BYOK.
- [ ] `npx wrangler tail` is clean. If you see errors, check
      `scriptVersion.id` first; the dashboard often shows logs from
      superseded deploys.

## Optional features

| Feature | Needs |
|---|---|
| Hosted chat models | Provider keys such as `OPENAI_API_KEY` or a Bedrock token. Leave them off and use BYOK only. |
| Billing (credits and Pro) | Dodo keys, plus product ids in the `wrangler.jsonc` vars |
| MCP OAuth state | `REDIS_URL` and `REDIS_API_KEY` (Upstash). Without them it falls back to cookie state. |
| Email sending | Cloudflare Email Sending on your domain, plus `EMAIL_FROM` |
| PostHog analytics | `VITE_PUBLIC_POSTHOG_KEY` and `VITE_PUBLIC_POSTHOG_HOST` |
| Skills seeding | R2 credentials in `.env.local`, then `pnpm seed:skills` |

## Local development notes

`pnpm dev` serves on port 3000. Sandbox containers are off locally
(`dev.enable_containers: false` in `wrangler.jsonc`), so sandbox tools can
only be tested against a deployed Worker.

Restart the dev server after adding or removing route files. A stale
server will not pick up new routes and the failure looks like a code bug.
