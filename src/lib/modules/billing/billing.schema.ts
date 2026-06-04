import type { ObjectId } from "mongodb";
import type { OrganizationPlan } from "../organization/organization.schema";

// ── Collection ───────────────────────────────────────────────────────

export const BILLING_ACCOUNTS_COLLECTION = "billingAccounts";

// ── Status ───────────────────────────────────────────────────────────

export type BillingAccountStatus = "active" | "trial" | "past_due" | "cancelled";

// ── Limits ───────────────────────────────────────────────────────────
// -1 means unlimited

export interface BillingLimits {
  maxSeats: number;
  maxTeams: number;
  maxProjectsPerTeam: number;
  maxWorkspaces: number;
  maxGoldenDatasets: number;
  maxDatasetStorageMb: number;
  maxEvaluationsPerMonth: number;
  maxRecommendationsPerMonth: number;
}

// ── Usage ────────────────────────────────────────────────────────────

export interface BillingUsage {
  currentSeats: number;
  evaluationsThisMonth: number;
  datasetStorageUsedMb: number;
}

// ── Evaluation credits (UC-P.2, Flow 2.1) ───────────────────────────

/** Reason for a credit balance change. */
export type CreditUsageReason =
  | "evaluation_run"
  | "top_up"
  | "plan_allowance"
  | "refund"
  | "adjustment"
  | "admin_grant";

/** Single credit transaction: amount is signed (negative = deduct, positive = add). */
export interface CreditUsageRecordDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  /** Signed: negative = deduction, positive = addition */
  amount: number;
  reason: CreditUsageReason;
  /** When reason is evaluation_run, link to evaluation. */
  evaluationId?: ObjectId;
  /** Optional reference (e.g. Stripe payment id for top_up). */
  referenceId?: string;
  createdAt: Date;
}

export const CREDIT_USAGE_RECORDS_COLLECTION = "creditUsageRecords";

// ── Document ─────────────────────────────────────────────────────────

export interface BillingAccountDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  plan: OrganizationPlan;
  limits: BillingLimits;
  usage: BillingUsage;
  /** Evaluation credit balance (consumable). Per org; deducted on run, added on top-up/plan allowance. */
  creditBalance: number;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  /** When true, subscription will not renew; access until currentPeriodEndsAt. */
  cancelAtPeriodEnd?: boolean;
  /** UC-P.4: Drift tracking add-on enabled (proactive drift monitoring and alerts). */
  driftTrackingEnabled?: boolean;
  /** Stripe subscription item id for drift add-on; used to cancel at period end. */
  driftAddOnSubscriptionItemId?: string;
  /** When true, drift add-on is scheduled to be removed at period end; access until then. */
  driftAddOnCancelAtPeriodEnd?: boolean;
  status: BillingAccountStatus;
  trialEndsAt?: Date;
  currentPeriodEndsAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ── Tier limit constants (SYS-10) ───────────────────────────────────

type StoredBillingLimits = Partial<BillingLimits> & { maxPresets?: number };

/** Full tier caps for `plan`, filling gaps from legacy partial `billingAccounts.limits`. */
export function resolveEffectiveLimits(
  plan: OrganizationPlan,
  stored?: StoredBillingLimits | null,
): BillingLimits {
  const tier = TIER_LIMITS[plan];
  if (!stored) return { ...tier };

  return {
    maxSeats: stored.maxSeats ?? tier.maxSeats,
    maxTeams: stored.maxTeams ?? tier.maxTeams,
    maxProjectsPerTeam: stored.maxProjectsPerTeam ?? tier.maxProjectsPerTeam,
    maxWorkspaces:
      stored.maxWorkspaces ?? stored.maxPresets ?? tier.maxWorkspaces,
    maxGoldenDatasets: stored.maxGoldenDatasets ?? tier.maxGoldenDatasets,
    maxDatasetStorageMb:
      stored.maxDatasetStorageMb ?? tier.maxDatasetStorageMb,
    maxEvaluationsPerMonth:
      stored.maxEvaluationsPerMonth ?? tier.maxEvaluationsPerMonth,
    maxRecommendationsPerMonth:
      stored.maxRecommendationsPerMonth ?? tier.maxRecommendationsPerMonth,
  };
}

export const TIER_LIMITS: Record<OrganizationPlan, BillingLimits> = {
  free: {
    maxSeats: 2,
    maxTeams: 1,
    maxProjectsPerTeam: 2,
    maxWorkspaces: 3,
    maxGoldenDatasets: 0,
    maxDatasetStorageMb: 0,
    maxEvaluationsPerMonth: 5,
    maxRecommendationsPerMonth: 5,
  },
  team: {
    maxSeats: 10,
    maxTeams: 3,
    maxProjectsPerTeam: 10,
    maxWorkspaces: -1,
    maxGoldenDatasets: 5,
    maxDatasetStorageMb: 100,
    maxEvaluationsPerMonth: 50,
    maxRecommendationsPerMonth: -1,
  },
  platform: {
    maxSeats: 50,
    maxTeams: 10,
    maxProjectsPerTeam: 25,
    maxWorkspaces: -1,
    maxGoldenDatasets: 25,
    maxDatasetStorageMb: 1024,
    maxEvaluationsPerMonth: 200,
    maxRecommendationsPerMonth: -1,
  },
  enterprise: {
    maxSeats: -1,
    maxTeams: -1,
    maxProjectsPerTeam: -1,
    maxWorkspaces: -1,
    maxGoldenDatasets: -1,
    maxDatasetStorageMb: -1,
    maxEvaluationsPerMonth: -1,
    maxRecommendationsPerMonth: -1,
  },
};

// ── Usage field keys (for incrementUsage) ────────────────────────────

export type BillingUsageField = keyof BillingUsage;

// ── Limit check result ──────────────────────────────────────────────

export interface LimitCheckResult {
  allowed: boolean;
  current: number;
  limit: number;
  percentUsed: number;
}

// ── Error classes ────────────────────────────────────────────────────

export class BillingAccountNotFoundError extends Error {
  constructor(orgId: string) {
    super(`Billing account not found for organization "${orgId}"`);
    this.name = "BillingAccountNotFoundError";
  }
}

export class BillingLimitExceededError extends Error {
  constructor(limitKey: string, current: number, limit: number) {
    super(
      `Limit exceeded for ${limitKey}: ${current}/${limit}. Please upgrade your plan.`,
    );
    this.name = "BillingLimitExceededError";
  }
}

export class InvalidPlanError extends Error {
  constructor(plan: string) {
    super(`Invalid billing plan: "${plan}"`);
    this.name = "InvalidPlanError";
  }
}

export class InsufficientCreditsError extends Error {
  constructor(
    public readonly balance: number,
    public readonly required: number,
  ) {
    super(
      `Insufficient credits: balance ${balance}, required ${required}. Please top up or upgrade your plan.`,
    );
    this.name = "InsufficientCreditsError";
  }
}

// ── Credit usage history filters ─────────────────────────────────────

export interface CreditUsageHistoryFilters {
  limit?: number;
  offset?: number;
  from?: Date;
  to?: Date;
  evaluationId?: ObjectId;
  reason?: CreditUsageReason;
}
