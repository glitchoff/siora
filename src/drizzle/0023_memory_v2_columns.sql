ALTER TABLE "memory_facts" ADD COLUMN "importance" real DEFAULT 0.5 NOT NULL;--> statement-breakpoint
ALTER TABLE "memory_facts" ADD COLUMN "confidence" real DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "memory_facts" ADD COLUMN "source_thread_id" text;--> statement-breakpoint
ALTER TABLE "memory_facts" ADD COLUMN "last_accessed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "memory_facts" ADD COLUMN "valid_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "memory_facts" ADD COLUMN "fts" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', "text")) STORED;--> statement-breakpoint
CREATE INDEX "memory_facts_fts_idx" ON "memory_facts" USING gin ("fts");