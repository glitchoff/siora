import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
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
