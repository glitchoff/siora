import { config } from 'dotenv'
import { defineConfig } from 'drizzle-kit'

config({ path: ['.env.local', '.env'] })

export default defineConfig({
  // Must match where the migration history actually lives. It was previously
  // './drizzle', which pointed at an orphan directory containing a single
  // squashed baseline migration — generating against that would fork history
  // and `db:push` would try to re-create every table that already exists.
  out: './src/drizzle',
  schema: './src/db/schema.ts',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? process.env.NEON_DB_URL ?? '',
  },
})
