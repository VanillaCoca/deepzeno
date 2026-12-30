import type { PlanTier, Subscription } from "../types";

export interface ModelRateCard {
  id: string;
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWrite5mPerMTok: number;
  cacheWrite1hPerMTok: number;
  hardJsonSchema: boolean;
}

/**
 * Verified Dec 29, 2026 model rate card (USD per 1M tokens).
 * Haiku 5.5 and Sonnet 5.5 retain hard grammar-constrained JSON guarantees;
 * Sonnet 5.6 is included for explicit eval comparison only.
 */
export const MODEL_RATES: Record<string, ModelRateCard> = {
  "claude-haiku-5-5": {
    id: "claude-haiku-5-5",
    inputPerMTok: 0.1,
    outputPerMTok: 0.5,
    cacheReadPerMTok: 0.01,
    cacheWrite5mPerMTok: 0.125,
    cacheWrite1hPerMTok: 0.2,
    hardJsonSchema: true,
  },
  "claude-sonnet-5-5": {
    id: "claude-sonnet-5-5",
    inputPerMTok: 2.0,
    outputPerMTok: 10.0,
    cacheReadPerMTok: 0.1,
    cacheWrite5mPerMTok: 2.5,
    cacheWrite1hPerMTok: 4.0,
    hardJsonSchema: true,
  },
  "claude-sonnet-5-6": {
    id: "claude-sonnet-5-6",
    inputPerMTok: 2.0,
    outputPerMTok: 10.0,
    cacheReadPerMTok: 0.1,
    cacheWrite5mPerMTok: 2.5,
    cacheWrite1hPerMTok: 4.0,
    hardJsonSchema: false,
  },
  "gpt-6.1-terra": {
    id: "gpt-6.1-terra",
    inputPerMTok: 1.0,
    outputPerMTok: 5.0,
    cacheReadPerMTok: 0.05,
    cacheWrite5mPerMTok: 1.25,
    cacheWrite1hPerMTok: 2.5,
    hardJsonSchema: true,
  },
};

export interface DetailedTokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWrite5mTokens?: number;
  cacheWrite1hTokens?: number;
}

const CONSERVATIVE_FALLBACK_RATE: ModelRateCard = {
  id: "fallback",
  inputPerMTok: 3.0,
  outputPerMTok: 15.0,
  cacheReadPerMTok: 0.3,
  cacheWrite5mPerMTok: 3.75,
  cacheWrite1hPerMTok: 6.0,
  hardJsonSchema: false,
};

/**
 * Meter exact USD spend against the account-level pool.
 * Unknown models fall back conservatively so free tiers can never become unbounded.
 */
export function meterCallUsd(
  modelId: string,
  usage: DetailedTokenUsage
): { usd: number; isEstimated: boolean } {
  const rate = MODEL_RATES[modelId] ?? CONSERVATIVE_FALLBACK_RATE;
  const isEstimated = !(modelId in MODEL_RATES);
  const usd =
    (usage.inputTokens * rate.inputPerMTok +
      usage.outputTokens * rate.outputPerMTok +
      (usage.cacheReadTokens ?? 0) * rate.cacheReadPerMTok +
      (usage.cacheWrite5mTokens ?? 0) * rate.cacheWrite5mPerMTok +
      (usage.cacheWrite1hTokens ?? 0) * rate.cacheWrite1hPerMTok) /
    1_000_000;
  return { usd: Number(usd.toFixed(6)), isEstimated };
}

export function billingPeriodKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export interface EffectiveEntitlements {
  effectivePlan: PlanTier;
  monthlyAiCapUsd: number;
  maxMembersPerProject: number;
  maxProjects: number;
  trialDaysRemaining: number | null;
}

/**
 * Account-level entitlements with automatic 14-day zero-card Team Trial
 * graceful downgrade to 1-member Solo Free ($0.30/mo USD cap).
 */
export function resolveEntitlements(
  sub: Subscription,
  now: Date = new Date()
): EffectiveEntitlements {
  if (sub.status !== "active") {
    return {
      effectivePlan: "free",
      monthlyAiCapUsd: 0.3,
      maxMembersPerProject: 1,
      maxProjects: 1,
      trialDaysRemaining: null,
    };
  }

  if (sub.plan_tier === "trial") {
    const endsAt = sub.trial_ends_at ? Date.parse(sub.trial_ends_at) : 0;
    const msLeft = endsAt - now.getTime();
    if (msLeft <= 0) {
      return {
        effectivePlan: "free",
        monthlyAiCapUsd: 0.3,
        maxMembersPerProject: 1,
        maxProjects: 1,
        trialDaysRemaining: 0,
      };
    }
    return {
      effectivePlan: "trial",
      monthlyAiCapUsd: 4.0,
      maxMembersPerProject: 5,
      maxProjects: 100,
      trialDaysRemaining: Math.ceil(msLeft / (24 * 60 * 60 * 1000)),
    };
  }

  if (sub.plan_tier === "team") {
    return {
      effectivePlan: "team",
      monthlyAiCapUsd: Number(sub.monthly_ai_cap_usd) || 4.0,
      maxMembersPerProject: Math.max(5, sub.max_members_per_proj),
      maxProjects: 100,
      trialDaysRemaining: null,
    };
  }

  if (sub.plan_tier === "studio") {
    return {
      effectivePlan: "studio",
      monthlyAiCapUsd: Number(sub.monthly_ai_cap_usd) || 12.0,
      maxMembersPerProject: Math.max(15, sub.max_members_per_proj),
      maxProjects: 500,
      trialDaysRemaining: null,
    };
  }

  return {
    effectivePlan: "free",
    monthlyAiCapUsd: 0.3,
    maxMembersPerProject: 1,
    maxProjects: 1,
    trialDaysRemaining: null,
  };
}

export type FundingDecision =
  | { allowed: true; source: "platform"; remainingUsd: number }
  | { allowed: true; source: "byok"; remainingUsd: number }
  | { allowed: false; reason: string; capUsd: number; spentUsd: number };

export function decideAccountFunding(params: {
  subscription: Subscription;
  spentUsdThisPeriod: number;
  hasOwnKey: boolean;
  now?: Date;
}): FundingDecision {
  const ent = resolveEntitlements(params.subscription, params.now);
  const remaining = Math.max(0, ent.monthlyAiCapUsd - params.spentUsdThisPeriod);
  if (params.spentUsdThisPeriod < ent.monthlyAiCapUsd) {
    return { allowed: true, source: "platform", remainingUsd: remaining };
  }
  if (params.hasOwnKey) {
    return { allowed: true, source: "byok", remainingUsd: 0 };
  }
  return {
    allowed: false,
    reason: `Monthly AI pool ($${ent.monthlyAiCapUsd.toFixed(2)}) reached on ${ent.effectivePlan} plan. Upgrade to Team Flat ($29/mo) or connect a BYOK key.`,
    capUsd: ent.monthlyAiCapUsd,
    spentUsd: params.spentUsdThisPeriod,
  };
}
