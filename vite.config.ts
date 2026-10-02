import { defineConfig, loadEnv } from 'vite'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Prerendering leaves a Miniflare/workerd handle open, so once it has written
// every page the build never returns and CI sits there forever without ever
// reaching `wrangler deploy`.
//
// The exit must NOT live in a `buildApp` hook. A post-ordered `buildApp` hook
// still runs *before* TanStack's prerender step, so exiting there kills the
// process mid-crawl and silently produces a build with zero HTML -- the deploy
// then succeeds while shipping nothing but a client-side SPA.
//
// Instead we exit from the prerender's own `onSuccess` callback. That fires once
// per page, so we debounce: every rendered page resets the timer, and when the
// crawl goes quiet the timer fires and the process exits. `dist/server/wrangler.json`
// and every HTML file are already written by that point.
const exitWhenCrawlFinishes = (quietMs = 2000) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  return () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => process.exit(0), quietMs)
    // Do not let the pending timer alone hold the event loop open.
    timer.unref?.()
  }
}

const isPublicPath = (_path: string) => true

// Miniflare refuses to boot a Hyperdrive binding unless it has a local Postgres
// connection string, and it checks only for a non-empty value. None of the
// prerendered public routes touch the database, so during a *build* a dummy
// loopback address is enough to satisfy the check and nothing ever dials it.
// This keeps a real database credential out of the build environment entirely.
//
// Deliberately scoped to the build: `vite dev` still uses the real local
// connection string, so local development keeps working against Neon.
const BUILD_ONLY_HYPERDRIVE_PLACEHOLDER =
  'postgresql://postgres:postgres@127.0.0.1:5432/postgres'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const isBuild = command === 'build'

  // Prerendering is on by default; set PRERENDER=0 to build without SSG.
  const prerender =
    isBuild && env.PRERENDER !== '0' && env.PRERENDER !== 'false'

  const hyperdriveLocal = isBuild
    ? (env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ??
      BUILD_ONLY_HYPERDRIVE_PLACEHOLDER)
    : (env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ??
      env.NEON_DB_URL)

  if (hyperdriveLocal) {
    process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE =
      hyperdriveLocal
  }

  // The TanStack devtools plugin rewrites `__root.tsx` during a build
  // ("Removed devtools code from: /src/routes/__root.tsx"). Loading it in a
  // production build is both pointless and a source of build-time surprises,
  // so it is dev-only.
  const onPrerenderPage = prerender ? exitWhenCrawlFinishes() : undefined

  return {
    resolve: { tsconfigPaths: true },
    environments: {
      ssr: {
        build: {
          rolldownOptions: {
            output: {
              // drizzle-orm's `column`/`sql` core and `pg-core` import each
              // other. Rolldown's default splitting puts them in two chunks
              // that then reference one another, and whichever entry workerd
              // evaluates first sees the other still uninitialised --
              // "Class extends value undefined" while prerendering. Forcing
              // one chunk removes the cycle entirely.
              advancedChunks: {
                groups: [
                  {
                    name: 'drizzle',
                    test: /[\\/]node_modules[\\/]drizzle-orm[\\/]/,
                  },
                ],
              },
            },
          },
        },
      },
    },
    plugins: [
      ...(isBuild ? [] : [devtools()]),
      cloudflare({ viteEnvironment: { name: 'ssr' } }),
      tanstackStart({
        prerender: {
          enabled: prerender,
          autoSubfolderIndex: true,
          autoStaticPathsDiscovery: true,
          crawlLinks: true,
          filter: (page: { path: string }) => isPublicPath(page.path),
          ...(onPrerenderPage ? { onSuccess: onPrerenderPage } : {}),
        },
        // Non-prerendered routes (e.g. cold /c/:id) serve the static shell
        // instead of runtime SSR — the Worker only executes for /api/*.
        spa: { enabled: true },
      }),
      viteReact(),
      tailwindcss(),
    ],
  }
})
