ALTER TABLE "message_feedback" DROP CONSTRAINT "message_feedback_message_id_messages_id_fk";
--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "skills" jsonb DEFAULT '[]'::jsonb;