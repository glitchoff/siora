import { defineConfig, loadEnv } from 'vite'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // Prerendering boots a Miniflare preview, and Miniflare refuses to start a
  // Hyperdrive binding without a local Postgres connection string. Workers Builds
  // injects secrets as build variables and Cloudflare documents
  // CLOUDFLARE_INCLUDE_PROCESS_ENV=true for exposing them to the build, so map
  // NEON_DB_URL onto the exact name Miniflare looks for. Setting
  // CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE (or a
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
          enabled: true,
          autoSubfolderIndex: true,
          autoStaticPathsDiscovery: true,
          crawlLinks: true,
        },
      }),
      viteReact(),
      tailwindcss(),
    ],
  }
})
