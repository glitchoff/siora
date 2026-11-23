import {
  pgTable,
  text,
  timestamp,
  boolean,
  jsonb,
  uuid,
  integer,
  numeric,
  smallint,
  index,
  check,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ============================================================
// BETTER AUTH TABLES — don't touch
// ============================================================

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
});

// ============================================================
// SHARED THREADS — a frozen snapshot of a published conversation
// ============================================================

/**
 * A published chat, copied at publish time.
 *
 * Deliberately NOT a pointer at `threads`. If the public page read the live
 * thread, then continuing, editing or deleting the original would silently
 * change or break a link that has already been handed out. Publishing copies
 * the messages here instead, so the original can drift freely and the share
 * link keeps serving exactly what was published.
 *
 * `sourceThreadId` is kept for provenance only — there is no foreign key and
 * no cascade, because deleting the source must not touch this row.
 */
export const sharedThreads = pgTable(
  "shared_threads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** Public URL segment. Unguessable, unrelated to any thread id. */
    slug: text("slug").notNull(),
    /** Who published it. Kept for retraction; never exposed on the public read. */
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Provenance only. No FK: the source may be deleted without affecting this. */
    sourceThreadId: text("source_thread_id"),
    title: text("title").notNull(),
    /** The last source message id included, so a republish can be compared. */
    uptoMessageId: text("upto_message_id"),
    /** Frozen message list: [{ id, role, text }]. */
    messages: jsonb("messages")
      .$type<{ id: string; role: string; text: string }[]>()
      .notNull()
      .default([]),
    indexable: boolean("indexable").default(true).notNull(),
    /** Null once retracted; the row and slug survive so a republish is stable. */
    retractedAt: timestamp("retracted_at", { withTimezone: true }),
    /** Monotonic per publication. The slug serves the newest live version. */
    currentVersion: integer("current_version").default(1).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [
    uniqueIndex("shared_threads_slug_uidx").on(t.slug),
    index("shared_threads_user_id_idx").on(t.userId),
    index("shared_threads_created_at_idx").on(t.createdAt),
  ],
);

/**
 * One frozen snapshot of a publication.
 *
 * Republishing appends a row rather than overwriting, so a link handed out for
 * v1 keeps serving v1. The publication row points at the newest live version;
 * retracting a version is a per-row `retracted_at`, so an old version can be
 * withdrawn without touching the current one.
 */
export const sharedThreadVersions = pgTable(
  "shared_thread_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    shareSlug: text("share_slug")
      .notNull()
      .references(() => sharedThreads.slug, { onDelete: "cascade" }),
    /** 1-based, unique per publication. */
    version: integer("version").notNull(),
    title: text("title").notNull(),
    /** The last source message id included in this snapshot. */
    uptoMessageId: text("upto_message_id"),
    messages: jsonb("messages")
      .$type<{ id: string; role: string; text: string }[]>()
      .notNull()
      .default([]),
    /** Null once this specific version is retracted. */
    retractedAt: timestamp("retracted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [
    uniqueIndex("shared_thread_versions_slug_version_uidx").on(t.shareSlug, t.version),
    index("shared_thread_versions_slug_idx").on(t.shareSlug),
  ],
);

// ============================================================
// USER SETTINGS — 1:1 with user
// ============================================================

export const userSettings = pgTable("user_settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  theme: text("theme").default("dark"),
  language: text("language").default("en"),
  timezone: text("timezone").default("UTC"),
  aiPersonality: jsonb("ai_personality").default({}),
  /** Per-user memory toggle — portrait injection + memory tools. Default on. */
  memoryEnabled: boolean("memory_enabled").default(true),
  mcpServers: jsonb("mcp_servers").default([]),
  imageModel: text("image_model").default("@cf/black-forest-labs/flux-2-klein-4b"),
  imageGenEnabled: boolean("image_gen_enabled").default(false),
  skills: jsonb("skills").$type<string[]>().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

// ============================================================
// THREADS — chat sessions
// ============================================================

export const threads = pgTable(
  "threads",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").default("Untitled"),
    preview: boolean("preview").default(false),
    pinned: boolean("pinned").default(false).notNull(),
    metadata: jsonb("metadata"),
    /** The resumable-stream id currently generating for this thread (null when idle). */
    activeStreamId: text("active_stream_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    index("threads_user_id_idx").on(t.userId),
    index("threads_created_at_idx").on(t.createdAt),
    index("threads_updated_at_idx").on(t.updatedAt),
    index("threads_user_updated_idx").on(t.userId, t.updatedAt),
  ],
);

// ============================================================
// MESSAGES — chat messages
// ============================================================

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    msgid: text("msgid").notNull(),
    parts: jsonb("parts")
      .default(sql`'[]'::jsonb`)
      .notNull(),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    index("messages_thread_id_idx").on(t.threadId),
    index("messages_thread_created_idx").on(t.threadId, t.createdAt),
    unique("messages_thread_msgid_unique").on(t.threadId, t.msgid),
    check(
      "messages_role_check",
      sql`role = ANY (ARRAY['user','assistant'])`,
    ),
  ],
);

// ============================================================
// SUBSCRIPTIONS — active plan per user
// ============================================================

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    plan: text("plan").notNull().default("free"),
    status: text("status").notNull().default("active"),
    provider: text("provider"),
    providerCustomerId: text("provider_customer_id"),
    providerSubscriptionId: text("provider_subscription_id"),
    providerPlanId: text("provider_plan_id"),
    currentPeriodStart: timestamp("current_period_start", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false),
    billingCycle: text("billing_cycle").notNull().default("monthly"),
    currency: text("currency").notNull().default("INR"),
    lastCreditsGrantedAt: timestamp("last_credits_granted_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    index("subscriptions_user_id_idx").on(t.userId),
    index("subscriptions_provider_sub_idx").on(t.providerSubscriptionId),
    check("subscriptions_plan_check", sql`plan = ANY (ARRAY['free','pro','max'])`),
    check(
      "subscriptions_status_check",
      sql`status = ANY (ARRAY['pending','active','halted','cancelled','expired'])`,
    ),
    unique("subscriptions_provider_sub_unique").on(t.providerSubscriptionId),
  ],
);

// ============================================================
// ORDERS — per charge record (monthly webhook)
// ============================================================

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id, {
      onDelete: "set null",
    }),
    plan: text("plan").notNull(),
    provider: text("provider"),
    providerOrderId: text("provider_order_id"),
    providerPaymentId: text("provider_payment_id"),
    providerReferenceId: text("provider_reference_id"),
    amount: integer("amount").notNull(), // in paise
    currency: text("currency").default("INR").notNull(),
    status: text("status").notNull().default("created"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    index("orders_user_id_idx").on(t.userId),
    index("orders_provider_order_idx").on(t.providerOrderId),
    index("orders_subscription_id_idx").on(t.subscriptionId),
    check("orders_status_check", sql`status = ANY (ARRAY['created','paid','failed'])`),
    unique("orders_provider_order_unique").on(t.providerOrderId),
    unique("orders_provider_payment_unique").on(t.providerPaymentId),
  ],
);

// ============================================================
// BILLING EVENTS — idempotency dedup for webhooks
// ============================================================

export const billingEvents = pgTable(
  "billing_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull().unique(),
    eventType: text("event_type").notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }).defaultNow().notNull(),
    payload: jsonb("payload").notNull(),
  },
  t => [index("billing_events_event_id_idx").on(t.eventId)],
);

// ============================================================
// USER CREDITS — live balance per user
// ============================================================

export const userCredits = pgTable(
  "user_credits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    balance: numeric("balance", { precision: 10, scale: 4 }).notNull().default("0"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  t => [index("user_credits_user_id_idx").on(t.userId)],
);

// ============================================================
// CREDIT LEDGER — append-only audit log
// ============================================================

export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    amount: numeric("amount", { precision: 10, scale: 4 }).notNull(),
    type: text("type").notNull(),
    description: text("description"),
    threadId: text("thread_id").references(() => threads.id, {
      onDelete: "set null",
    }),
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    modelId: text("model_id"),
    metadata: jsonb("metadata").default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [
    index("credit_ledger_user_id_idx").on(t.userId),
    index("credit_ledger_type_idx").on(t.type),
    index("credit_ledger_created_at_idx").on(t.createdAt),
    index("credit_ledger_thread_id_idx").on(t.threadId),
    index("credit_ledger_user_model_date_idx").on(t.userId, t.modelId, t.createdAt),
    check(
      "credit_ledger_type_check",
      sql`type = ANY (ARRAY['pre_deduct','actual_debit','refund','purchase','bonus','admin','renewal'])`,
    ),
  ],
);

// ============================================================
// UPLOADS — file uploads per user
// ============================================================

export const uploads = pgTable(
  "uploads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    threadId: text("thread_id").references(() => threads.id, {
      onDelete: "set null",
    }),
    fileKey: text("file_key").notNull(),
    fileUrl: text("file_url").notNull(),
    fileName: text("file_name").notNull(),
    fileSize: integer("file_size").notNull(), // in bytes
    fileType: text("file_type").notNull(),
    liked: boolean("liked").default(false),
    metadata: jsonb("metadata").default({}),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    index("uploads_user_id_idx").on(t.userId),
    index("uploads_thread_id_idx").on(t.threadId),
    index("uploads_created_at_idx").on(t.createdAt),
  ],
);

// ============================================================
// SECRETS — encrypted BYOK keys
// ============================================================

export const secrets = pgTable(
  "secrets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    secretKey: text("secret_key").notNull(), // e.g. 'openai_api_key'
    ciphertext: text("ciphertext").notNull(),
    iv: text("iv").notNull(),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    index("secrets_user_id_idx").on(t.userId),
    unique("secrets_user_key_unique").on(t.userId, t.secretKey),
  ],
);

// ============================================================
// MODELS — custom models with BYOK
// ============================================================

export const models = pgTable(
  "models",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // display name
    modelId: text("model_id").notNull(), // e.g. 'gpt-4o'
    provider: text("provider").notNull(), // 'openai' | 'anthropic' | 'groq' etc
    secretId: uuid("secret_id").references(() => secrets.id, {
      onDelete: "set null",
    }),
    config: jsonb("config").default({}), // temperature, system prompt etc
    isActive: boolean("is_active").default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  t => [index("models_user_id_idx").on(t.userId), index("models_provider_idx").on(t.provider)],
);

export const featureUsage = pgTable(
  "feature_usage",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    feature: text("feature").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [index("feature_usage_user_feature_created_idx").on(t.userId, t.feature, t.createdAt)],
);

// ============================================================
// TOKEN USAGE — per-request token spend per model category,
// summed daily against the bundled plan limits
// ============================================================

export const tokenUsage = pgTable(
  "token_usage",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Model category bucket: base | flagship | pro */
    category: text("category").notNull(),
    modelId: text("model_id").notNull(),
    /** Total tokens (input + output) for this request. */
    tokens: integer("tokens").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [
    index("token_usage_user_category_created_idx").on(t.userId, t.category, t.createdAt),
    index("token_usage_user_created_idx").on(t.userId, t.createdAt),
  ],
);

export const workerTokenUses = pgTable(
  "worker_token_uses",
  {
    jti: text("jti").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [
    index("worker_token_uses_user_id_idx").on(t.userId),
    index("worker_token_uses_scope_idx").on(t.scope),
    index("worker_token_uses_expires_at_idx").on(t.expiresAt),
  ],
);

// ============================================================
// PORTRAITS — fixed-budget user memory, injected into the system prompt
// ============================================================

export const portraits = pgTable("portraits", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** The paragraph-structured portrait text, within PORTRAIT_MAX_TOKENS. */
  content: text("content").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

// ============================================================
// USER AGENTS — the user's enabled agents (≤5) + last-used for "recent"
// ============================================================

export const userAgents = pgTable(
  "user_agents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The agent/mode id from the static catalogue (e.g. 'chess-teacher'). */
    modeId: text("mode_id").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    index("user_agents_user_id_idx").on(t.userId),
    index("user_agents_user_enabled_idx").on(t.userId, t.enabled),
    index("user_agents_user_last_used_idx").on(t.userId, t.lastUsedAt),
    uniqueIndex("user_agents_user_mode_uidx").on(t.userId, t.modeId),
  ],
);

// ============================================================
// MCP SERVERS — custom and system-configured integrations
// ============================================================

export const mcpServers = pgTable(
  "mcp_servers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    catalogId: text("catalog_id"), // 'github', 'notion', etc. (null for custom)
    name: text("name").notNull(),
    transportType: text("transport_type").$type<"http" | "sse">().notNull().default("http"),
    url: text("url").notNull(),
    authType: text("auth_type")
      .$type<"none" | "apiKey" | "oauth">()
      .notNull()
      .default("none"),
    isEnabled: boolean("is_enabled").notNull().default(true),
    disabledTools: jsonb("disabled_tools").$type<string[]>().default([]),
    lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
    lastError: text("last_error"),
    /** Observed at verify time, never inferred from the URL (D19, D23). */
    negotiatedProtocolVersion: text("negotiated_protocol_version"),
    sessionDependence: text("session_dependence").$type<
      "stateless" | "session-stateful" | "unknown" | null
    >(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    index("mcp_servers_user_id_idx").on(t.userId),
    index("mcp_servers_user_id_enabled_idx").on(t.userId, t.isEnabled),
  ],
);

// ============================================================
// MCP TOOL POLICIES — per-user approval rules for MCP tools.
// One row per (user, server, tool): "always" auto-runs the tool,
// "deny" blocks it. Missing row = ask the user each time.
// ============================================================

export const mcpToolPolicies = pgTable(
  "mcp_tool_policies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    serverId: uuid("server_id")
      .notNull()
      .references(() => mcpServers.id, { onDelete: "cascade" }),
    toolName: text("tool_name").notNull(),
    action: text("action").$type<"always" | "deny">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    index("mcp_tool_policies_user_id_idx").on(t.userId),
    uniqueIndex("mcp_tool_policies_user_server_tool_uidx").on(t.userId, t.serverId, t.toolName),
  ],
);

// ============================================================
// PAYMENT — per payment record from Dodo Payments webhook
// ============================================================

export const payment = pgTable("payment", {
  id: text("id").primaryKey(), // payment_id from webhook
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at"),
  brandId: text("brand_id"),
  businessId: text("business_id"),
  cardIssuingCountry: text("card_issuing_country"),
  cardLastFour: text("card_last_four"),
  cardNetwork: text("card_network"),
  cardType: text("card_type"),
  currency: text("currency").notNull(),
  digitalProductsDelivered: boolean("digital_products_delivered").default(false),
  discountId: text("discount_id"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  paymentLink: text("payment_link"),
  paymentMethod: text("payment_method"),
  paymentMethodType: text("payment_method_type"),
  settlementAmount: integer("settlement_amount"),
  settlementCurrency: text("settlement_currency"),
  settlementTax: integer("settlement_tax"),
  status: text("status"),
  subscriptionId: text("subscription_id"),
  tax: integer("tax"),
  totalAmount: integer("total_amount").notNull(),
  // JSON fields for complex objects
  billing: jsonb("billing"), // Billing address object
  customer: jsonb("customer"), // Customer data object
  disputes: jsonb("disputes"), // Disputes array
  metadata: jsonb("metadata"), // Metadata object
  productCart: jsonb("product_cart"), // Product cart array
  refunds: jsonb("refunds"), // Refunds array
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
});

// ============================================================
// MESSAGE FEEDBACK — user reports and feedback on AI responses
// ============================================================

export const messageFeedback = pgTable(
  "message_feedback",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    messageId: text("message_id").notNull(),
    threadId: text("thread_id")
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type").notNull().default("report"),
    message: text("message").notNull(),
    metadata: jsonb("metadata").default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [
    index("message_feedback_user_id_idx").on(t.userId),
    index("message_feedback_thread_id_idx").on(t.threadId),
    index("message_feedback_message_id_idx").on(t.messageId),
    check("message_feedback_type_check", sql`type = ANY (ARRAY['report','feedback'])`),
  ],
);

// ============================================================
// DODO SUBSCRIPTION — active subscription details from Dodo Payments
// ============================================================

export const dodosubscription = pgTable(
  "dodosubscription",
  {
    id: text("id").primaryKey(), // subscription_id from webhook
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at"),
    status: text("status").notNull(), // active, on_hold, cancelled, expired, failed
    productId: text("product_id").notNull(),
    customerId: text("customer_id").notNull(),
    businessId: text("business_id"),
    brandId: text("brand_id"),
    currency: text("currency").notNull(),
    amount: integer("amount").notNull(),
    interval: text("interval"), // monthly, yearly
    intervalCount: integer("interval_count"),
    trialPeriodDays: integer("trial_period_days"),
    currentPeriodStart: timestamp("current_period_start"),
    currentPeriodEnd: timestamp("current_period_end"),
    cancelledAt: timestamp("cancelled_at"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false),
    endedAt: timestamp("ended_at"),
    discountId: text("discount_id"),
    // JSON fields for complex objects
    customer: jsonb("customer"), // Customer data
    metadata: jsonb("metadata"), // Metadata
    productCart: jsonb("product_cart"), // Product cart
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  },
  t => [
    index("dodosubscription_user_id_idx").on(t.userId),
    index("dodosubscription_user_id_status_idx").on(t.userId, t.status),
    index("dodosubscription_customer_id_idx").on(t.customerId),
  ],
);

// ============================================================
// NOTES — the persistent document library
// ============================================================
//
// A note is a living document, not a file and not a chat reply. Tabs and their
// blocks live in one jsonb column (`doc`) rather than a table per block: a note
// is always read and written whole, and the block model already carries stable
// ids, so a row per block would buy nothing but joins.
//
// Comments are a separate table because they are independently addressable and
// they carry a round trip to the model (`@Siora` mention).

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Untitled"),
    /** A short line under the title — "Prepared for Abhay, covers ch. 24". */
    byline: text("byline"),
    /** NoteDoc: NoteTab[] with blocks. See src/lib/notes/blocks.ts. */
    doc: jsonb("doc").notNull().default(sql`'[]'::jsonb`),
    /**
     * R2 object key for the note's markdown source.
     *
     * A note is an `.md` file: the markdown is the portable artefact the user
     * can open in any editor, and R2 is where it lives. The `doc` column is the
     * structured mirror the editor and the model read, kept in step with it.
     * Nullable for rows that predate this column.
     */
    r2Key: text("r2_key"),
    /**
     * The thread this note belongs to. **This is the access boundary.**
     *
     * A note is scoped per thread, not per user: the model sees only the notes
     * created in the conversation it is in, so a new chat starts clean and one
     * conversation's documents never leak into another's context. Nullable
     * only for rows that predate this column.
     */
    threadId: text("thread_id").references(() => threads.id, {
      onDelete: "cascade",
    }),
    /** Legacy provenance column, superseded by `threadId`. */
    sourceThreadId: text("source_thread_id"),
    icon: text("icon"),
    pinned: boolean("pinned").notNull().default(false),
    /** Bumped on every write so the editor can detect a stale tab. */
    revision: integer("revision").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [
    index("notes_user_id_idx").on(t.userId),
    index("notes_user_updated_idx").on(t.userId, t.updatedAt),
  ],
);

export const noteComments = pgTable(
  "note_comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    noteId: uuid("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The block this thread is anchored to. Null = document-level. */
    blockId: text("block_id"),
    /** Quoted text at the time of creation, so the anchor survives an edit. */
    anchorText: text("anchor_text"),
    /** 'user' | 'assistant' */
    author: text("author").notNull().default("user"),
    body: text("body").notNull(),
    /** True when the body mentions @Siora and should be sent to the model. */
    sentToModel: boolean("sent_to_model").notNull().default(false),
    /** Thread created for the reply, if one was. */
    replyThreadId: text("reply_thread_id"),
    /** Null while the thread is open; set when resolved. */
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [
    index("note_comments_note_id_idx").on(t.noteId),
    index("note_comments_block_id_idx").on(t.blockId),
    check("note_comments_author_check", sql`author = ANY (ARRAY['user','assistant'])`),
  ],
);

// ============================================================
// AGENT SCHEDULES — a user's schedule for a schedulable agent
// ============================================================

export const agentSchedules = pgTable(
  "agent_schedules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The agent/mode id (e.g. 'chess-teacher'). */
    agentId: text("agent_id").notNull(),
    /** 'daily' | 'weekly' */
    cadence: text("cadence").notNull(),
    /** User's local time of day, 'HH:MM'. */
    timeLocal: text("time_local").notNull(),
    /** 0-6 for weekly cadence. */
    weekday: smallint("weekday"),
    /** IANA timezone (default UTC). */
    timezone: text("timezone").notNull(),
    /**
     * ISO-3166 alpha-2 country for this schedule's context — what the agent
     * considers "local". Detected from the user's connection at setup and
     * overridable; stored here rather than resolved per run because a
     * scheduled run has no request object. Nullable: rows created before this
     * existed, and agents that do not care.
     */
    country: text("country"),
    /** Non-secret setup inputs (e.g. { username: '...' }). */
    inputs: jsonb("inputs"),
    /** The schedule action: { type: 'prompt', prompt } or a specialized type. */
    action: jsonb("action"),
    /** MCP catalogId when the agent requires a connection. */
    connectionId: text("connection_id"),
    /** The user-selected model for this schedule (ask.md A-6). */
    model: text("model"),
    /** Memory on/off: when true, runs reuse one persistent thread (past runs +
     *  user replies in context). When false (default), each run gets a fresh
     *  thread. TICKET-053. */
    keepHistory: boolean("keep_history").notNull().default(false),
    /** The persistent thread id when `keepHistory` is true (reused each run);
     *  null when the schedule uses fresh per-run threads. */
    threadId: text("thread_id"),
    enabled: boolean("enabled").notNull().default(true),
    /** Precomputed next run time in UTC (DST-safe). */
    nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull(),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    lastStatus: text("last_status"),
    /**
     * Delivery channel ids for a completed run, e.g. ['telegram'] (TICKET-082).
     * Empty/null means thread-only. The thread is always written regardless —
     * delivery is a notification on top, never a replacement.
     */
    delivery: jsonb("delivery").$type<string[]>().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    // One schedule per (user, agent) — but NOT for generic agent-less
    // schedules, which run in the default mode and may be many.
    uniqueIndex("agent_schedules_user_agent_uidx")
      .on(t.userId, t.agentId)
      .where(sql`("action"->>'generic')::boolean IS NOT TRUE`),
    index("agent_schedules_enabled_next_run_idx").on(t.enabled, t.nextRunAt),
  ],
);

// ============================================================
// SCHEDULED AGENT RUNS — ledger per run (idempotency + history + cost)
// ============================================================

export const scheduledAgentRuns = pgTable(
  "scheduled_agent_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => agentSchedules.id, { onDelete: "cascade" }),
    /** The scheduled-for instant (UTC) — idempotency key with schedule_id. */
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    /** 'queued' | 'running' | 'done' | 'skipped' | 'failed' */
    status: text("status").notNull(),
    threadId: text("thread_id"),
    creditsSpent: numeric("credits_spent"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  t => [
    uniqueIndex("scheduled_agent_runs_schedule_for_uidx").on(t.scheduleId, t.scheduledFor),
    index("scheduled_agent_runs_status_idx").on(t.status),
  ],
);

