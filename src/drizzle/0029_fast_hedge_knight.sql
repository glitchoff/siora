CREATE TABLE "mcp_tool_policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"server_id" uuid NOT NULL,
	"tool_name" text NOT NULL,
	"action" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "mcp_tool_policies" ADD CONSTRAINT "mcp_tool_policies_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mcp_tool_policies" ADD CONSTRAINT "mcp_tool_policies_server_id_mcp_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."mcp_servers"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "mcp_tool_policies_user_id_idx" ON "mcp_tool_policies" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "mcp_tool_policies_user_server_tool_uidx" ON "mcp_tool_policies" USING btree ("user_id","server_id","tool_name");