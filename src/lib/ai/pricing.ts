/**
 * Pricing & plan-tier infrastructure — the single source of truth for which
 * plan unlocks which model tier.
 *
 * This is the `pricing.ts` referenced by `.memory/human-instruct.md` item 13/14
 * (port of the ancient siora `lib/config/pricing.ts`). It owns the PLAN shape
 * and the gating helpers; the actual gates are wired from call sites
 * (model-selector, chat request, feature limits) that consume these helpers.
 *
 * Design notes:
 * - Model pricing (USD/1M tokens) lives on each `SioraModel.pricing` in
 *   `model.ts`; billing tunables (markup, credits-per-USD, PRO_PLAN credits)
 *   live in `lib/billing/config.ts`. This file is the *tier/gating* layer only.
 * - Only Free and Pro plans ship today. The model catalog carries a `max` tier
 *   string (for a future Max plan), but no Max plan is sold — gating here only
 *   reasons over free/pro until a Max plan exists.
 */
import type { SioraModelTier } from './model.ts'
import { PRO_PLAN } from '#/lib/billing/config.ts'

export type PlanTier = 'free' | 'pro'

/** A resolved effective plan for a user (active subscription or free). */
export interface ResolvedPlan {
  tier: PlanTier
  /** True when an active paid subscription backs this tier. */
  active: boolean
  /** Dodo plan id that grants the tier, if any. */
  planId?: string | null
}

/** Model-tier access rule: a higher tier grants everything below it. */
const TIER_RANK: Record<string, number> = { free: 0, pro: 1 }

/**
 * The plan tier a model-access check should run as, mirroring the server's
 * `getUserTier`: an active subscription **or** any positive credit balance
 * unlocks Pro models. Used anywhere the client has to pre-filter a model list
 * (the schedule editor) so the list matches what the server will accept.
 */
export function accessPlanFromBilling(billing: {
  plan?: { status?: string | null } | null
  credits?: number | null
} | null | undefined): PlanTier {
  const active = billing?.plan?.status === 'active'
  return active || (billing?.credits ?? 0) > 0 ? 'pro' : 'free'
}

/**
 * True when `plan` can use a model/feature gated at `required`. Pro unlocks
 * Pro-tier models; free users get free-tier models only. A future `max` model
 * tier resolves to the top rank of the shipped plans (pro) — no Max plan yet.
 */
export function canAccess(required: SioraModelTier | null | undefined, plan: PlanTier): boolean {
  const need = required ?? 'free'
  const needRank = TIER_RANK[need] ?? 1 // unknown tiers (e.g. max) rank as pro
  const planRank = TIER_RANK[plan] ?? 0
  return planRank >= needRank
}

/**
 * Resolve a user's effective plan from billing data. An active subscription to
 * a known paid plan grants its tier; otherwise the user is on the free tier.
 * Unknown plan ids fall back to free rather than erroring.
 */
export function resolvePlan(plan: {
  plan?: string | null
  status?: string | null
  cancelAtPeriodEnd?: boolean
  providerPlanId?: string | null
} | null): ResolvedPlan {
  if (!plan) return { tier: 'free', active: false }
  const active = plan.status === 'active'
  if (!active) return { tier: 'free', active: false }

  // Map a known plan id/name to a tier. "pro" is the only shipped paid plan.
  const name = plan.plan ?? plan.providerPlanId ?? ''
  if (name === 'pro' || name === PRO_PLAN.id) {
    return { tier: 'pro', active: true, planId: plan.providerPlanId ?? PRO_PLAN.id }
  }
  return { tier: 'free', active: false }
}

/** Effective tier for UI copy, given a resolved plan. */
export function effectiveTier(plan: ResolvedPlan | null | undefined): PlanTier {
  return plan?.tier ?? 'free'
}

/** Human label for a tier (for badges, gating copy). */
export function tierLabel(tier: PlanTier): string {
  return tier === 'pro' ? 'Pro' : 'Free'
}

/** Monthly credits a paid tier grants (mirrors billing config). */
export function monthlyCreditsFor(tier: PlanTier): number {
  return tier === 'pro' ? PRO_PLAN.monthlyCredits : 0
}

/** The free daily request allowance (from billing config). */
export function freeDailyRequests(): number {
  return 10
}