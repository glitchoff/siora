import { defineConfig, loadEnv } from 'vite'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Prerendering happens inside Vite's `buildApp` hook (tanstack's postServerBuild),
// and it leaves a Miniflare/workerd handle open. The build therefore does all its
// work and then never returns, so CI sits there until it is killed and never
// reaches the deploy step. `closeBundle` is too early -- it fires before
// prerender, which silently produces an empty build.
//
// Exiting from a post-ordered `buildApp` hook runs after prerender has written
// every page and after `dist/server/wrangler.json` exists, so the deploy still
// gets a complete build.
const forceExitAfterBuild = (): import('vite').Plugin => ({
  name: 'siora-force-exit-after-build',
  buildApp: {
    order: 'post',
    async handler() {
      process.exit(0)
    },
  },
})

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

  return {
    resolve: { tsconfigPaths: true },
    plugins: [
      devtools(),
      cloudflare({ viteEnvironment: { name: 'ssr' } }),
      tanstackStart({
        server: {
          build: {
            staticNodeEnv: true,
          },
        },
        prerender: {
          enabled: prerender,
          autoSubfolderIndex: true,
          autoStaticPathsDiscovery: true,
          crawlLinks: true,
          filter: (page: { path: string }) => isPublicPath(page.path),
        },
      }),
      viteReact(),
      tailwindcss(),
      ...(env.FORCE_EXIT === '0' ? [] : [forceExitAfterBuild()]),
    ],
  }
})
