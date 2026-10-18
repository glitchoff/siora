CREATE TABLE "agent_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"agent_id" text NOT NULL,
	"cadence" text NOT NULL,
	"time_local" text NOT NULL,
	"weekday" smallint,
	"timezone" text NOT NULL,
	"inputs" jsonb,
	"connection_id" text,
	"model" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"next_run_at" timestamp with time zone NOT NULL,
	"last_run_at" timestamp with time zone,
	"last_status" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "scheduled_agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schedule_id" uuid NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"thread_id" text,
	"credits_spent" numeric,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "agent_schedules" ADD CONSTRAINT "agent_schedules_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_agent_runs" ADD CONSTRAINT "scheduled_agent_runs_schedule_id_agent_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."agent_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_schedules_user_agent_uidx" ON "agent_schedules" USING btree ("user_id","agent_id");--> statement-breakpoint
CREATE INDEX "agent_schedules_enabled_next_run_idx" ON "agent_schedules" USING btree ("enabled","next_run_at");--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_agent_runs_schedule_for_uidx" ON "scheduled_agent_runs" USING btree ("schedule_id","scheduled_for");--> statement-breakpoint
CREATE INDEX "scheduled_agent_runs_status_idx" ON "scheduled_agent_runs" USING btree ("status");