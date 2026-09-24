ALTER TABLE "subscriptions" RENAME COLUMN "razorpay_subscription_id" TO "provider_subscription_id";--> statement-breakpoint
ALTER TABLE "subscriptions" RENAME COLUMN "razorpay_plan_id" TO "provider_plan_id";--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "provider" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "provider_customer_id" text;--> statement-breakpoint
ALTER TABLE "orders" RENAME COLUMN "razorpay_order_id" TO "provider_order_id";--> statement-breakpoint
ALTER TABLE "orders" RENAME COLUMN "razorpay_payment_id" TO "provider_payment_id";--> statement-breakpoint
ALTER TABLE "orders" DROP COLUMN "razorpay_signature";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "provider" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "provider_reference_id" text;--> statement-breakpoint
ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_razorpay_sub_unique";--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_provider_sub_unique" UNIQUE("provider_subscription_id");--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_razorpay_order_unique";--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_razorpay_payment_unique";--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_provider_order_unique" UNIQUE("provider_order_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_provider_payment_unique" UNIQUE("provider_payment_id");--> statement-breakpoint
DROP INDEX "subscriptions_razorpay_sub_idx";--> statement-breakpoint
CREATE INDEX "subscriptions_provider_sub_idx" ON "subscriptions" USING btree ("provider_subscription_id");--> statement-breakpoint
DROP INDEX "orders_razorpay_order_idx";--> statement-breakpoint
CREATE INDEX "orders_provider_order_idx" ON "orders" USING btree ("provider_order_id");--> statement-breakpoint
CREATE TABLE "billing_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "billing_events_event_id_unique" UNIQUE("event_id")
);--> statement-breakpoint
CREATE INDEX "billing_events_event_id_idx" ON "billing_events" USING btree ("event_id");
