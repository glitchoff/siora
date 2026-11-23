/**
 * Apply the notes tables. Additive and idempotent — safe to re-run.
 * Scoped to notes + note_comments only; the shared_threads diff in the
 * generated migration belongs to tables that already exist and is skipped.
 */
import { config } from 'dotenv'
import { neon } from '@neondatabase/serverless'

config({ path: ['.env.local', '.env'] })

const url = process.env.DATABASE_URL ?? process.env.NEON_DB_URL
if (!url) {
  console.error('No DATABASE_URL / NEON_DB_URL found')
  process.exit(1)
}

const sql = neon(url)

const statements = [
  `CREATE TABLE IF NOT EXISTS "notes" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "user_id" text NOT NULL,
    "title" text DEFAULT 'Untitled' NOT NULL,
    "byline" text,
    "doc" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "source_thread_id" text,
    "icon" text,
    "pinned" boolean DEFAULT false NOT NULL,
    "revision" integer DEFAULT 1 NOT NULL,
    "thread_id" text,
    "r2_key" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `ALTER TABLE "notes" ADD COLUMN IF NOT EXISTS "thread_id" text`,
  `ALTER TABLE "notes" ADD COLUMN IF NOT EXISTS "r2_key" text`,
  `CREATE INDEX IF NOT EXISTS "notes_thread_id_idx" ON "notes" ("thread_id")`,
  `CREATE TABLE IF NOT EXISTS "note_comments" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "note_id" uuid NOT NULL,
    "user_id" text NOT NULL,
    "block_id" text,
    "anchor_text" text,
    "author" text DEFAULT 'user' NOT NULL,
    "body" text NOT NULL,
    "sent_to_model" boolean DEFAULT false NOT NULL,
    "reply_thread_id" text,
    "resolved_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `DO $$ BEGIN
    ALTER TABLE "notes" ADD CONSTRAINT "notes_user_id_user_id_fk"
      FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `DO $$ BEGIN
    ALTER TABLE "note_comments" ADD CONSTRAINT "note_comments_note_id_notes_id_fk"
      FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `DO $$ BEGIN
    ALTER TABLE "note_comments" ADD CONSTRAINT "note_comments_user_id_user_id_fk"
      FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `DO $$ BEGIN
    ALTER TABLE "note_comments" ADD CONSTRAINT "note_comments_author_check"
      CHECK (author = ANY (ARRAY['user','assistant']));
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `CREATE INDEX IF NOT EXISTS "notes_user_id_idx" ON "notes" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "notes_user_updated_idx" ON "notes" ("user_id","updated_at")`,
  `CREATE INDEX IF NOT EXISTS "note_comments_note_id_idx" ON "note_comments" ("note_id")`,
  `CREATE INDEX IF NOT EXISTS "note_comments_block_id_idx" ON "note_comments" ("block_id")`,
]

for (const s of statements) {
  await sql.query(s)
  console.log('ok:', s.split('\n')[0].trim().slice(0, 70))
}

const tables = await sql.query(
  `SELECT table_name FROM information_schema.tables
   WHERE table_schema='public' AND table_name IN ('notes','note_comments') ORDER BY table_name`,
)
console.log('\nVERIFIED tables:', tables.map((t) => t.table_name).join(', '))

const cols = await sql.query(
  `SELECT table_name, column_name, data_type FROM information_schema.columns
   WHERE table_schema='public' AND table_name IN ('notes','note_comments')
   ORDER BY table_name, ordinal_position`,
)
for (const c of cols) {
  console.log(`  ${c.table_name}.${c.column_name} : ${c.data_type}`)
}

