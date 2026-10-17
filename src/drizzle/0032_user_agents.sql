CREATE TABLE "user_agents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"mode_id" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "user_agents" ADD CONSTRAINT "user_agents_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_agents_user_id_idx" ON "user_agents" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_agents_user_enabled_idx" ON "user_agents" USING btree ("user_id","enabled");--> statement-breakpoint
CREATE INDEX "user_agents_user_last_used_idx" ON "user_agents" USING btree ("user_id","last_used_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_agents_user_mode_uidx" ON "user_agents" USING btree ("user_id","mode_id");