CREATE TABLE "worker_token_uses" (
	"jti" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"scope" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "worker_token_uses" ADD CONSTRAINT "worker_token_uses_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "worker_token_uses_user_id_idx" ON "worker_token_uses" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "worker_token_uses_scope_idx" ON "worker_token_uses" USING btree ("scope");
--> statement-breakpoint
CREATE INDEX "worker_token_uses_expires_at_idx" ON "worker_token_uses" USING btree ("expires_at");
