ALTER TABLE "threads" ADD COLUMN "pinned" boolean DEFAULT false NOT NULL;
CREATE INDEX "threads_user_pinned_updated_idx" ON "threads" USING btree ("user_id","pinned","updated_at" DESC);
