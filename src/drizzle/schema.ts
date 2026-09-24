import { pgTable, foreignKey, text, timestamp, unique, boolean, index, check, jsonb, uuid, numeric, integer } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"



export const account = pgTable("account", {
	id: text().primaryKey().notNull(),
	accountId: text("account_id").notNull(),
	providerId: text("provider_id").notNull(),
	userId: text("user_id").notNull(),
	accessToken: text("access_token"),
	refreshToken: text("refresh_token"),
	idToken: text("id_token"),
	accessTokenExpiresAt: timestamp("access_token_expires_at", { mode: 'string' }),
	refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { mode: 'string' }),
	scope: text(),
	password: text(),
	createdAt: timestamp("created_at", { mode: 'string' }).notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "account_user_id_user_id_fk"
		}).onDelete("cascade"),
]);

export const verification = pgTable("verification", {
	id: text().primaryKey().notNull(),
	identifier: text().notNull(),
	value: text().notNull(),
	expiresAt: timestamp("expires_at", { mode: 'string' }).notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }),
	updatedAt: timestamp("updated_at", { mode: 'string' }),
});

export const user = pgTable("user", {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	email: text().notNull(),
	emailVerified: boolean("email_verified").notNull(),
	image: text(),
	createdAt: timestamp("created_at", { mode: 'string' }).notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).notNull(),
}, (table) => [
	unique("user_email_unique").on(table.email),
]);

export const messages = pgTable("messages", {
	id: text().primaryKey().notNull(),
	threadId: text("thread_id").notNull(),
	role: text().notNull(),
	msgid: text().notNull(),
	parts: jsonb().default([]).notNull(),
	metadata: jsonb(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow(),
}, (table) => [
	index("messages_thread_created_idx").using("btree", table.threadId.asc().nullsLast().op("timestamptz_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	index("messages_thread_id_idx").using("btree", table.threadId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.threadId],
			foreignColumns: [threads.id],
			name: "messages_thread_id_threads_id_fk"
		}).onDelete("cascade"),
	unique("messages_thread_msgid_unique").on(table.threadId, table.msgid),
	check("messages_role_check", sql`role = ANY (ARRAY['user'::text, 'assistant'::text])`),
]);

export const session = pgTable("session", {
	id: text().primaryKey().notNull(),
	expiresAt: timestamp("expires_at", { mode: 'string' }).notNull(),
	token: text().notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).notNull(),
	ipAddress: text("ip_address"),
	userAgent: text("user_agent"),
	userId: text("user_id").notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "session_user_id_user_id_fk"
		}).onDelete("cascade"),
	unique("session_token_unique").on(table.token),
]);

export const threads = pgTable("threads", {
	id: text().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	title: text().default('Untitled'),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow(),
	preview: boolean().default(false),
	metadata: jsonb(),
}, (table) => [
	index("threads_created_at_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	index("threads_updated_at_idx").using("btree", table.updatedAt.asc().nullsLast().op("timestamptz_ops")),
	index("threads_user_id_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	index("threads_user_updated_idx").using("btree", table.userId.asc().nullsLast().op("text_ops"), table.updatedAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "threads_user_id_user_id_fk"
		}).onDelete("cascade"),
]);

export const memories = pgTable("memories", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	title: text(),
	content: text().notNull(),
	isActive: boolean("is_active").default(true),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow(),
}, (table) => [
	index("memories_user_id_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "memories_user_id_user_id_fk"
		}).onDelete("cascade"),
]);

export const models = pgTable("models", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	name: text().notNull(),
	modelId: text("model_id").notNull(),
	provider: text().notNull(),
	secretId: uuid("secret_id"),
	config: jsonb().default({}),
	isActive: boolean("is_active").default(true),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow(),
}, (table) => [
	index("models_provider_idx").using("btree", table.provider.asc().nullsLast().op("text_ops")),
	index("models_user_id_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.secretId],
			foreignColumns: [secrets.id],
			name: "models_secret_id_secrets_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "models_user_id_user_id_fk"
		}).onDelete("cascade"),
]);

export const creditLedger = pgTable("credit_ledger", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	amount: numeric({ precision: 10, scale:  4 }).notNull(),
	type: text().notNull(),
	description: text(),
	threadId: text("thread_id"),
	orderId: uuid("order_id"),
	modelId: text("model_id"),
	metadata: jsonb().default({}),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("credit_ledger_created_at_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	index("credit_ledger_thread_id_idx").using("btree", table.threadId.asc().nullsLast().op("text_ops")),
	index("credit_ledger_type_idx").using("btree", table.type.asc().nullsLast().op("text_ops")),
	index("credit_ledger_user_id_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	index("credit_ledger_user_model_date_idx").using("btree", table.userId.asc().nullsLast().op("text_ops"), table.modelId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.orderId],
			foreignColumns: [orders.id],
			name: "credit_ledger_order_id_orders_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.threadId],
			foreignColumns: [threads.id],
			name: "credit_ledger_thread_id_threads_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "credit_ledger_user_id_user_id_fk"
		}).onDelete("cascade"),
	check("credit_ledger_type_check", sql`type = ANY (ARRAY['pre_deduct'::text, 'actual_debit'::text, 'refund'::text, 'purchase'::text, 'bonus'::text, 'admin'::text])`),
]);

export const userCredits = pgTable("user_credits", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	balance: numeric({ precision: 10, scale:  4 }).default('0').notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow(),
}, (table) => [
	index("user_credits_user_id_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "user_credits_user_id_user_id_fk"
		}).onDelete("cascade"),
	unique("user_credits_user_id_unique").on(table.userId),
]);

export const orders = pgTable("orders", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	subscriptionId: uuid("subscription_id"),
	plan: text().notNull(),
	razorpayOrderId: text("razorpay_order_id"),
	razorpayPaymentId: text("razorpay_payment_id"),
	razorpaySignature: text("razorpay_signature"),
	amount: integer().notNull(),
	currency: text().default('INR').notNull(),
	status: text().default('created').notNull(),
	metadata: jsonb(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow(),
}, (table) => [
	index("orders_razorpay_order_idx").using("btree", table.razorpayOrderId.asc().nullsLast().op("text_ops")),
	index("orders_subscription_id_idx").using("btree", table.subscriptionId.asc().nullsLast().op("uuid_ops")),
	index("orders_user_id_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.subscriptionId],
			foreignColumns: [subscriptions.id],
			name: "orders_subscription_id_subscriptions_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "orders_user_id_user_id_fk"
		}).onDelete("cascade"),
	unique("orders_razorpay_order_unique").on(table.razorpayOrderId),
	unique("orders_razorpay_payment_unique").on(table.razorpayPaymentId),
	check("orders_status_check", sql`status = ANY (ARRAY['created'::text, 'paid'::text, 'failed'::text])`),
]);

export const subscriptions = pgTable("subscriptions", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	plan: text().default('free').notNull(),
	status: text().default('active').notNull(),
	razorpaySubscriptionId: text("razorpay_subscription_id"),
	razorpayPlanId: text("razorpay_plan_id"),
	currentPeriodStart: timestamp("current_period_start", { withTimezone: true, mode: 'string' }),
	currentPeriodEnd: timestamp("current_period_end", { withTimezone: true, mode: 'string' }),
	cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false),
	cancelledAt: timestamp("cancelled_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow(),
	billingCycle: text("billing_cycle").default('monthly').notNull(),
	currency: text().default('INR').notNull(),
	lastCreditsGrantedAt: timestamp("last_credits_granted_at", { withTimezone: true, mode: 'string' }),
}, (table) => [
	index("subscriptions_razorpay_sub_idx").using("btree", table.razorpaySubscriptionId.asc().nullsLast().op("text_ops")),
	index("subscriptions_user_id_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "subscriptions_user_id_user_id_fk"
		}).onDelete("cascade"),
	unique("subscriptions_user_id_unique").on(table.userId),
	unique("subscriptions_razorpay_sub_unique").on(table.razorpaySubscriptionId),
	check("subscriptions_plan_check", sql`plan = ANY (ARRAY['free'::text, 'pro'::text, 'max'::text])`),
	check("subscriptions_status_check", sql`status = ANY (ARRAY['pending'::text, 'active'::text, 'halted'::text, 'cancelled'::text, 'expired'::text])`),
]);

export const secrets = pgTable("secrets", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	secretKey: text("secret_key").notNull(),
	ciphertext: text().notNull(),
	iv: text().notNull(),
	metadata: jsonb(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow(),
}, (table) => [
	index("secrets_user_id_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "secrets_user_id_user_id_fk"
		}).onDelete("cascade"),
	unique("secrets_user_key_unique").on(table.userId, table.secretKey),
]);

export const uploads = pgTable("uploads", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	threadId: text("thread_id"),
	fileKey: text("file_key").notNull(),
	fileUrl: text("file_url").notNull(),
	fileName: text("file_name").notNull(),
	fileSize: integer("file_size").notNull(),
	fileType: text("file_type").notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow(),
}, (table) => [
	index("uploads_created_at_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	index("uploads_thread_id_idx").using("btree", table.threadId.asc().nullsLast().op("text_ops")),
	index("uploads_user_id_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.threadId],
			foreignColumns: [threads.id],
			name: "uploads_thread_id_threads_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "uploads_user_id_user_id_fk"
		}).onDelete("cascade"),
]);

export const razorpayEvents = pgTable("razorpay_events", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	eventId: text("event_id").notNull(),
	eventType: text("event_type").notNull(),
	processedAt: timestamp("processed_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	payload: jsonb().notNull(),
}, (table) => [
	index("razorpay_events_event_id_idx").using("btree", table.eventId.asc().nullsLast().op("text_ops")),
	unique("razorpay_events_event_id_unique").on(table.eventId),
]);

export const userSettings = pgTable("user_settings", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	theme: text().default('dark'),
	language: text().default('en'),
	timezone: text().default('UTC'),
	aiPersonality: jsonb("ai_personality").default({}),
	memories: jsonb().default([]),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow(),
	memoryPreference: boolean("memory_preference").default(true),
	mcpServers: jsonb("mcp_servers").default([]),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "user_settings_user_id_user_id_fk"
		}).onDelete("cascade"),
	unique("user_settings_user_id_unique").on(table.userId),
]);

export const mcpServers = pgTable("mcp_servers", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	catalogId: text("catalog_id"),
	name: text().notNull(),
	transportType: text("transport_type").default('http').notNull(),
	url: text().notNull(),
	authType: text("auth_type").default('none').notNull(),
	isEnabled: boolean("is_enabled").default(true).notNull(),
	disabledTools: jsonb("disabled_tools").default([]),
	lastTestedAt: timestamp("last_tested_at", { withTimezone: true, mode: 'string' }),
	lastError: text("last_error"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow(),
}, (table) => [
	index("mcp_servers_user_id_enabled_idx").using("btree", table.userId.asc().nullsLast().op("text_ops"), table.isEnabled.asc().nullsLast().op("text_ops")),
	index("mcp_servers_user_id_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "mcp_servers_user_id_user_id_fk"
		}).onDelete("cascade"),
]);

export const featureUsage = pgTable("feature_usage", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: text("user_id").notNull(),
	feature: text().notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("feature_usage_user_feature_created_idx").using("btree", table.userId.asc().nullsLast().op("text_ops"), table.feature.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "feature_usage_user_id_user_id_fk"
		}).onDelete("cascade"),
]);
