/**
 * Every number and label the pricing page shows, resolved from the real
 * billing config.
 *
 * The page used to hardcode `$9.99`, `1,000 credits`, `150 credits = $1` and
 * `7%` as literals. That drifts silently: change `PRO_PLAN.dollars` and the
 * page keeps advertising the old price. Everything here reads from the single
 * source (`lib/billing/config.ts`, `lib/ai/pricing.ts`, `lib/ai/model.ts`), so
 * a price change lands in one place.
 *
 * This is also what makes the route prerenderable: the copy is static at build
 * time, and only the user's own balance/plan is read after mount.
 */

import { freeModels } from "#/lib/ai/model.ts";
import { freeDailyRequests } from "#/lib/ai/pricing.ts";
import {
	CREDITS_PER_USD,
	MARKUP,
	MIN_ARBITRARY_PURCHASE_USD,
	PRO_PLAN,
} from "#/lib/billing/config.ts";

/** Markup as a display percentage: 1.07 -> "7". */
export const MARKUP_PERCENT = Math.round((MARKUP - 1) * 100);

export const MIN_PURCHASE_USD = MIN_ARBITRARY_PURCHASE_USD;

export const PRO_PRICE_USD = PRO_PLAN.dollars;
export const PRO_MONTHLY_CREDITS = PRO_PLAN.monthlyCredits;

export const FREE_DAILY_REQUESTS = freeDailyRequests();

/** Human list of free-tier models, e.g. "DeepSeek V4 Flash + GLM 5.3 Flash". */
export const FREE_MODEL_NAMES = freeModels.map((m) => m.label).join(" + ");

/** Quick top-up chips. Kept small and round so they read as one-tap choices. */
export const QUICK_AMOUNTS = [10, 25, 50] as const;

/** USD -> credits, for the live estimate under the amount input. */
export function creditsForAmount(dollars: number): number {
	return Math.round(dollars * CREDITS_PER_USD);
}

export const PRO_PRICE_LABEL = `$${PRO_PRICE_USD.toFixed(2)}`;
export const CREDITS_PER_USD_LABEL = `${CREDITS_PER_USD} credits = $1`;
export const MIN_PURCHASE_LABEL = `$${MIN_PURCHASE_USD}`;

/** One row of the plan comparison. `null` renders as an em dash. */
export interface ComparisonRowData {
	label: string;
	free: string | null;
	pro: string | null;
	payg: string | null;
}

export const COMPARISON_ROWS: ComparisonRowData[] = [
	{
		label: "Price",
		free: "Free",
		pro: `${PRO_PRICE_LABEL} / mo`,
		payg: "Any amount",
	},
	{
		label: "Requests",
		free: `${FREE_DAILY_REQUESTS} / day`,
		pro: `${PRO_MONTHLY_CREDITS.toLocaleString()} credits / mo`,
		payg: "Unlimited*",
	},
	{
		label: "Models",
		free: FREE_MODEL_NAMES,
		pro: "All models",
		payg: "All models",
	},
	{ label: "Billing", free: null, pro: "Auto-renew", payg: "Pay per use" },
	{ label: "Rollover", free: null, pro: "Uncapped", payg: null },
];

/** The plan columns, in display order. Drives both the table and the mobile
 *  card layout so they can never disagree. */
export const PLAN_COLUMNS = [
	{ key: "free", label: "Free" },
	{ key: "pro", label: "Pro" },
	{ key: "payg", label: "Pay as you go" },
] as const;
