ALTER TABLE "uploads" ADD COLUMN "liked" boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE "uploads" ADD COLUMN "metadata" jsonb DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "image_model" text DEFAULT '@cf/black-forest-labs/flux-2-klein-4b';--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "image_gen_enabled" boolean DEFAULT false;