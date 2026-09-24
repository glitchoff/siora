ALTER TABLE "messages" DROP CONSTRAINT "messages_role_check";--> statement-breakpoint
ALTER TABLE "memory_facts" ADD COLUMN "kind" text DEFAULT 'observation' NOT NULL;--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "observed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_role_check" CHECK (role = ANY (ARRAY['user','assistant','portrait']));