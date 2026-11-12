import { defineConfig, loadEnv } from 'vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

import { readdirSync } from 'node:fs'
import { join } from 'node:path'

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

/**
 * Pages safe to prerender to a static HTML file at build time.
 *
 * Everything except `/admin`. The admin area reads the user table, so
 * prerendering it would write signed-in admin data into a file under `dist/client`
 * that is then served to whoever requests that URL — no session, no auth check,
 * because it never reaches the Worker. Build-time rendering has no session
 * cookie, so today it would only produce an empty shell; that is luck, not a
 * guarantee, so the exclusion is explicit.
 *
 * This is the only route group whose data depends on the requester, which is
 * exactly why it is named here rather than left to the crawl.
 */
const isPublicPath = (path: string) => !path.startsWith('/admin')

/**
 * Per-connector landing pages, listed explicitly.
 *
 * They cannot be discovered by crawling. The `/apps` catalogue renders its grid
 * from the zustand store after mount, so the prerendered `/apps` HTML is an
 * 8 kB shell containing zero `/apps/<slug>` anchors -- and `crawlLinks` follows
 * anchors only. Without this list the connector pages build fine, serve fine at
 * runtime, and silently never reach `dist/client`: a real HTML file per page,
 * which is the entire point of them.
 *
 * Sourced from the guide filenames on disk, so adding a guide needs no edit
 * here.
 *
 * `readdirSync` is safe here and ONLY here: this runs in Node at config-load
 * time, not in workerd at request time. The app itself reads the same
 * directory through `import.meta.glob` in `src/lib/mcp-docs.ts`, because
 * `node:fs` does not exist in the Worker.
 */
const connectorPages = () => {
  const dir = join(process.cwd(), 'content', 'mcp')
  let slugs: string[] = []
  try {
    slugs = readdirSync(dir)
      .filter(f => f.endsWith('.mdx'))
      .map(f => f.replace(/\.mdx$/, ''))
  } catch {
    slugs = []
  }
  return slugs.filter(Boolean).map(slug => ({ path: `/apps/${slug}` }))
}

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

/**
 * Keep `standardwebhooks` out of the SSR dep optimizer.
 *
 * It is a CJS package (stablelib/base64, fast-sha256), so Vite pre-bundles it
 * for the `ssr` environment into `node_modules/.vite/deps_ssr`. The Cloudflare
 * plugin forces `ignoreOutdatedRequests: true` for that environment, and on
 * Windows the optimizer commit renames `deps_ssr` on the event loop. That opens
 * a window where a request for the entry fails with "The file does not exist at
 * ... which is in the optimize deps directory" -- after which Vite's module
 * runner caches the failed fetch and every request dies for the session.
 *
 * Imported from one dynamic route, so it is not worth a pre-bundle. Excluded,
 * Vite transforms it per-request, which also resolves it from its real path so
 * its `./timing_safe_equal` sibling import works.
 *
 * NOTE: only set for `serve`. The plugin merges this into `build` too, where an
 * externalized dep would be a bare import workerd cannot resolve.
 */
const SSR_OPTIMIZE_DEPS_EXCLUDE = ['standardwebhooks']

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

  const onPrerenderPage = prerender ? exitWhenCrawlFinishes() : undefined

  return {
    resolve: { tsconfigPaths: true },
    environments: {
      ssr: {
        optimizeDeps: {
          ...(isBuild ? {} : { exclude: SSR_OPTIMIZE_DEPS_EXCLUDE }),
        },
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
      cloudflare({ viteEnvironment: { name: 'ssr' } }),
      tanstackStart({
        pages: connectorPages(),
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
