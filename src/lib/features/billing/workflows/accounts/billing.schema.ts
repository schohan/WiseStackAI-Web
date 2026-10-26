import type { ObjectId } from "mongodb";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import { normalizeOrganizationPlan } from "../../../../modules/organization/organization.schema";
import {
  getPlanTierConfig,
} from "./plan-config";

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
  /** Drift watch slots included in plan (0 = none). */
  maxMonitoredEvals: number;
}

// ── Usage ────────────────────────────────────────────────────────────

export interface BillingUsage {
  currentSeats: number;
  evaluationsThisMonth: number;
  datasetStorageUsedMb: number;
}

// ── Evaluation credits (UC-P.2, Flow 2.1) ───────────────────────────

/** Reason for a credit balance change. */
export const CREDIT_USAGE_REASONS = [
  "evaluation_run",
  "top_up",
  "plan_allowance",
  "monthly_allowance",
  "refund",
  "adjustment",
  "admin_grant",
  "drift_monitor",
  "quality_analysis",
  "safety_analysis",
  "storage_overage",
  "archive",
  "golden_synthesis",
  "model_matcher",
  "quick_prompt",
] as const;

export type CreditUsageReason = (typeof CREDIT_USAGE_REASONS)[number];

export function isCreditUsageReason(value: string): value is CreditUsageReason {
  return (CREDIT_USAGE_REASONS as readonly string[]).includes(value);
}

/** Where a model rate on a spend line came from. */
export type CreditRateSource = "charge_time" | "backfill";

/** One model's share of a credit charge or refund. Lines sum to the parent amount. */
export interface CreditSpendModelLine {
  modelId?: string;
  inferenceId?: string;
  displayName: string;
  providerSlug?: string;
  /** Signed credits. Negative on a charge, positive on a refund. */
  credits: number;
  sampleCount?: number;
  /** Flat credits applied per billable sample, or per model when sampleCount is 1. */
  unitCredits: number;
  input1kTokens?: number;
  output1kTokens?: number;
  currency?: string;
  /** Set when production pricing settles a provider bill onto this line. */
  providerCostUsd?: number;
  rateSource?: CreditRateSource;
}

/** Scope copied onto a spend or refund row at write time. */
export interface CreditSpendAttribution {
  activityId?: string;
  teamId?: ObjectId | null;
  projectId?: ObjectId | null;
  workspaceId?: ObjectId | null;
  createdBy?: ObjectId;
  models?: CreditSpendModelLine[];
  /** Charge row this refund reverses. */
  reversesUsageId?: ObjectId;
  /** Original spend reason, stored on refund rows so reports can net by activity. */
  spendReason?: CreditUsageReason;
}

export interface CreditLedgerWriteOptions {
  evaluationId?: ObjectId;
  referenceId?: string;
  attribution?: CreditSpendAttribution;
}

/** Single credit transaction: amount is signed (negative = deduct, positive = add). */
export interface CreditUsageRecordDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  /** Signed: negative = deduction, positive = addition */
  amount: number;
  reason: CreditUsageReason;
  /** When reason is evaluation_run, link to evaluation. */
  evaluationId?: ObjectId;
  /** Optional reference (e.g. Stripe payment id for top_up, or a run id). */
  referenceId?: string;
  /** Run or job id for spend and refund rows. */
  activityId?: string;
  teamId?: ObjectId | null;
  projectId?: ObjectId | null;
  /** Workspace preset id. */
  workspaceId?: ObjectId | null;
  createdBy?: ObjectId;
  models?: CreditSpendModelLine[];
  reversesUsageId?: ObjectId;
  spendReason?: CreditUsageReason;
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
  /** Auto top-up when credit balance falls at or below threshold (demo / Stripe). */
  autoTopOff?: {
    enabled: boolean;
    threshold: number;
    packId: string;
  };
  status: BillingAccountStatus;
  trialEndsAt?: Date;
  currentPeriodEndsAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ── Tier limit constants (SYS-10) ───────────────────────────────────

type StoredBillingLimits = Partial<BillingLimits> & { maxPresets?: number };

/** Build tier limits from centralized plan config (workspace cap only; rest unlimited). */
function limitsForPlan(plan: OrganizationPlan): BillingLimits {
  const tier = getPlanTierConfig(plan);
  const unlimited = -1;
  return {
    maxWorkspaces: tier.maxWorkspaces,
    maxSeats: unlimited,
    maxTeams: unlimited,
    maxProjectsPerTeam: unlimited,
    maxGoldenDatasets: unlimited,
    maxDatasetStorageMb: unlimited,
    maxEvaluationsPerMonth: 0,
    maxRecommendationsPerMonth: unlimited,
    maxMonitoredEvals: unlimited,
  };
}

export function resolveEffectiveLimits(
  planInput: OrganizationPlan | string,
  stored?: StoredBillingLimits | null,
): BillingLimits {
  const plan = normalizeOrganizationPlan(String(planInput));
  const tier = limitsForPlan(plan);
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
    maxMonitoredEvals:
      (stored as { maxMonitoredEvals?: number }).maxMonitoredEvals ??
      tier.maxMonitoredEvals,
  };
}

export const TIER_LIMITS: Record<OrganizationPlan, BillingLimits> = {
  free: limitsForPlan("free"),
  starter: limitsForPlan("starter"),
  growth: limitsForPlan("growth"),
  business: limitsForPlan("business"),
  enterprise: limitsForPlan("enterprise"),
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
    public readonly orgName?: string,
  ) {
    const orgHint = orgName ? ` for ${orgName}` : "";
    super(
      `Insufficient credits${orgHint}: balance ${balance.toLocaleString()}, required ${required.toLocaleString()}. Please top up or upgrade your plan.`,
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
  referenceId?: string;
  reason?: CreditUsageReason;
}
