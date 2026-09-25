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

// Every `_app.*` route sits behind the `_app.tsx` beforeLoad session gate, so
// prerendering them is pointless -- they can only ever emit a redirect to
// /login. They are also the only routes that would reach the database during the
// build. `/pricing` looks public but is `_app.pricing.tsx`, so it is gated too.
const PUBLIC_PATHS = new Set([
  '/',
  '/about',
  '/contact',
  '/terms',
  '/privacy',
  '/refund',
  '/login',
  '/blog',
])

const isPublicPath = (path: string) => {
  const normalised = path.length > 1 ? path.replace(/\/+$/, '') : path
  return PUBLIC_PATHS.has(normalised) || normalised.startsWith('/blog/')
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // Prerendering boots a Miniflare preview to crawl routes, and Miniflare leaves
  // a handle open that stops the build process from exiting. It is therefore off
  // by default and opt-in via PRERENDER=1, which keeps `vite build &&
  // wrangler deploy` on the standard, reliably-terminating path.
  const prerender = env.PRERENDER === '1' || env.PRERENDER === 'true'

  // Miniflare refuses to start a Hyperdrive binding without a local Postgres
  // connection string, so map NEON_DB_URL onto the exact name it looks for.
  // Setting CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE (or a
  // localConnectionString on the binding) bypasses this entirely.
  const hyperdriveLocal =
    env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE || env.NEON_DB_URL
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
      forceExitAfterBuild(),
    ],
  }
})
