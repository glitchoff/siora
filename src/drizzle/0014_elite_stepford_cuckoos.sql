-- 1. MIGRATE RAZORPAY_EVENTS TO BILLING_EVENTS (PRESERVES DATA)
ALTER TABLE "razorpay_events" RENAME TO "billing_events";
--> statement-breakpoint
ALTER TABLE "billing_events" RENAME CONSTRAINT "razorpay_events_pkey" TO "billing_events_pkey";
--> statement-breakpoint
ALTER TABLE "billing_events" DROP CONSTRAINT IF EXISTS "razorpay_events_event_id_key";
--> statement-breakpoint
ALTER TABLE "billing_events" DROP CONSTRAINT IF EXISTS "razorpay_events_event_id_unique";
--> statement-breakpoint
ALTER TABLE "billing_events" ADD CONSTRAINT "billing_events_event_id_unique" UNIQUE ("event_id");
--> statement-breakpoint
ALTER TABLE "billing_events" ADD COLUMN "provider" text;
--> statement-breakpoint
UPDATE "billing_events" SET "provider" = 'razorpay' WHERE "provider" IS NULL;
--> statement-breakpoint
ALTER TABLE "billing_events" ALTER COLUMN "provider" SET NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "billing_events_event_id_idx" ON "billing_events" USING btree ("event_id");
--> statement-breakpoint

-- 2. MIGRATE ORDERS TABLE (RAZORPAY COLUMNS -> PROVIDER COLUMNS)
ALTER TABLE "orders" ADD COLUMN "provider" text;
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "provider_order_id" text;
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "provider_payment_id" text;
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "provider_reference_id" text;
--> statement-breakpoint
UPDATE "orders" 
SET "provider" = 'razorpay',
    "provider_order_id" = "razorpay_order_id",
    "provider_payment_id" = "razorpay_payment_id",
    "provider_reference_id" = "razorpay_signature"
WHERE "razorpay_order_id" IS NOT NULL OR "razorpay_payment_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "orders_razorpay_order_id_key";
--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "orders_razorpay_order_unique";
--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "orders_razorpay_payment_id_key";
--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "orders_razorpay_payment_unique";
--> statement-breakpoint
DROP INDEX IF EXISTS "orders_razorpay_order_idx";
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_provider_order_unique" UNIQUE ("provider_order_id");
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_provider_payment_unique" UNIQUE ("provider_payment_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_provider_order_idx" ON "orders" USING btree ("provider_order_id");
--> statement-breakpoint
ALTER TABLE "orders" DROP COLUMN IF EXISTS "razorpay_order_id";
--> statement-breakpoint
ALTER TABLE "orders" DROP COLUMN IF EXISTS "razorpay_payment_id";
--> statement-breakpoint
ALTER TABLE "orders" DROP COLUMN IF EXISTS "razorpay_signature";
--> statement-breakpoint

-- 3. MIGRATE SUBSCRIPTIONS TABLE (RAZORPAY COLUMNS -> PROVIDER COLUMNS)
ALTER TABLE "subscriptions" ADD COLUMN "provider" text;
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "provider_customer_id" text;
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "provider_subscription_id" text;
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "provider_plan_id" text;
--> statement-breakpoint
UPDATE "subscriptions" 
SET "provider" = 'razorpay',
    "provider_subscription_id" = "razorpay_subscription_id",
    "provider_plan_id" = "razorpay_plan_id"
WHERE "razorpay_subscription_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "subscriptions" DROP CONSTRAINT IF EXISTS "subscriptions_razorpay_subscription_id_key";
--> statement-breakpoint
ALTER TABLE "subscriptions" DROP CONSTRAINT IF EXISTS "subscriptions_razorpay_sub_unique";
--> statement-breakpoint
DROP INDEX IF EXISTS "subscriptions_razorpay_sub_idx";
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_provider_sub_unique" UNIQUE ("provider_subscription_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscriptions_provider_sub_idx" ON "subscriptions" USING btree ("provider_subscription_id");
--> statement-breakpoint
ALTER TABLE "subscriptions" DROP COLUMN IF EXISTS "razorpay_subscription_id";
--> statement-breakpoint
ALTER TABLE "subscriptions" DROP COLUMN IF EXISTS "razorpay_plan_id";