ALTER TABLE "agent_schedules" ADD COLUMN "keep_history" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_schedules" ADD COLUMN "thread_id" text;