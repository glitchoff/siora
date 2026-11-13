import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // `quickjs.ts` imports a `.wasm` and expects a pre-compiled
  // `WebAssembly.Module` — that conversion is done by `@cloudflare/vite-plugin`
  // at build time, which Vitest does not run. Under Node the same thing is one
  // synchronous call, so teach Vite how to load it instead of mocking the
  // module: the executor tests then exercise the real QuickJS runtime.
  plugins: [
    {
      name: 'wasm-as-module',
      enforce: 'pre',
      async transform(_code, id) {
        if (!id.endsWith('.wasm')) return null
        const { readFileSync } = await import('node:fs')
        const base64 = readFileSync(id).toString('base64')
        return {
          code: `export default new WebAssembly.Module(Uint8Array.from(atob(${JSON.stringify(base64)}), c => c.charCodeAt(0)))`,
          map: null,
        }
      },
    },
  ],
  resolve: {
    // The app uses the `#/*` subpath import from package.json. Node resolves it
    // at runtime for Vite, but Vitest's resolver needs it spelled out.
    alias: [{ find: /^#\//, replacement: fileURLToPath(new URL('./src/', import.meta.url)) }],
  },
  test: {
    // Node environment: the BYOK logic is server-side (crypto, drizzle, SDKs).
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Nothing here touches the network or a real DB; keep it honest if that
    // ever changes.
    restoreMocks: true,
  },
})
