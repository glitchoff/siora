import { relations } from "drizzle-orm/relations";
import { user, account, threads, messages, session, memories, secrets, models, orders, creditLedger, userCredits, subscriptions, uploads, userSettings, mcpServers, featureUsage } from "./schema";

export const accountRelations = relations(account, ({one}) => ({
	user: one(user, {
		fields: [account.userId],
		references: [user.id]
	}),
}));

export const userRelations = relations(user, ({many}) => ({
	accounts: many(account),
	sessions: many(session),
	threads: many(threads),
	memories: many(memories),
	models: many(models),
	creditLedgers: many(creditLedger),
	userCredits: many(userCredits),
	orders: many(orders),
	subscriptions: many(subscriptions),
	secrets: many(secrets),
	uploads: many(uploads),
	userSettings: many(userSettings),
	mcpServers: many(mcpServers),
	featureUsages: many(featureUsage),
}));

export const messagesRelations = relations(messages, ({one}) => ({
	thread: one(threads, {
		fields: [messages.threadId],
		references: [threads.id]
	}),
}));

export const threadsRelations = relations(threads, ({one, many}) => ({
	messages: many(messages),
	user: one(user, {
		fields: [threads.userId],
		references: [user.id]
	}),
	creditLedgers: many(creditLedger),
	uploads: many(uploads),
}));

export const sessionRelations = relations(session, ({one}) => ({
	user: one(user, {
		fields: [session.userId],
		references: [user.id]
	}),
}));

export const memoriesRelations = relations(memories, ({one}) => ({
	user: one(user, {
		fields: [memories.userId],
		references: [user.id]
	}),
}));

export const modelsRelations = relations(models, ({one}) => ({
	secret: one(secrets, {
		fields: [models.secretId],
		references: [secrets.id]
	}),
	user: one(user, {
		fields: [models.userId],
		references: [user.id]
	}),
}));

export const secretsRelations = relations(secrets, ({one, many}) => ({
	models: many(models),
	user: one(user, {
		fields: [secrets.userId],
		references: [user.id]
	}),
}));

export const creditLedgerRelations = relations(creditLedger, ({one}) => ({
	order: one(orders, {
		fields: [creditLedger.orderId],
		references: [orders.id]
	}),
	thread: one(threads, {
		fields: [creditLedger.threadId],
		references: [threads.id]
	}),
	user: one(user, {
		fields: [creditLedger.userId],
		references: [user.id]
	}),
}));

export const ordersRelations = relations(orders, ({one, many}) => ({
	creditLedgers: many(creditLedger),
	subscription: one(subscriptions, {
		fields: [orders.subscriptionId],
		references: [subscriptions.id]
	}),
	user: one(user, {
		fields: [orders.userId],
		references: [user.id]
	}),
}));

export const userCreditsRelations = relations(userCredits, ({one}) => ({
	user: one(user, {
		fields: [userCredits.userId],
		references: [user.id]
	}),
}));

export const subscriptionsRelations = relations(subscriptions, ({one, many}) => ({
	orders: many(orders),
	user: one(user, {
		fields: [subscriptions.userId],
		references: [user.id]
	}),
}));

export const uploadsRelations = relations(uploads, ({one}) => ({
	thread: one(threads, {
		fields: [uploads.threadId],
		references: [threads.id]
	}),
	user: one(user, {
		fields: [uploads.userId],
		references: [user.id]
	}),
}));

export const userSettingsRelations = relations(userSettings, ({one}) => ({
	user: one(user, {
		fields: [userSettings.userId],
		references: [user.id]
	}),
}));

export const mcpServersRelations = relations(mcpServers, ({one}) => ({
	user: one(user, {
		fields: [mcpServers.userId],
		references: [user.id]
	}),
}));

export const featureUsageRelations = relations(featureUsage, ({one}) => ({
	user: one(user, {
		fields: [featureUsage.userId],
		references: [user.id]
	}),
}));