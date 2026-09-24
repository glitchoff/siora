ALTER TABLE "messages" DROP CONSTRAINT "messages_role_check";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "memories";--> statement-breakpoint
ALTER TABLE "user_settings" DROP COLUMN "memory_preference";--> statement-breakpoint
ALTER TABLE "threads" DROP COLUMN "observed_at";--> statement-breakpoint
DROP TABLE "memory_facts";--> statement-breakpoint
DROP TABLE "memories";--> statement-breakpoint
ALTER TABLE "memory_summaries" RENAME TO "portraits";--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_role_check" CHECK (role = ANY (ARRAY['user','assistant']));