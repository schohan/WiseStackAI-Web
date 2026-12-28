import type { CreditLimitUsage } from "./credit-limit-view";
import type { ObjectId } from "mongodb";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import { normalizeOrganizationPlan } from "../../../../modules/organization/organization.schema";
import type { AutoTopOffPause } from "./auto-top-off-settings";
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
  maxProjects: number;
  maxGoldenDatasets: number;
  maxDatasetStorageMb: number;
  maxBenchmarksPerMonth: number;
  maxRecommendationsPerMonth: number;
  /** Drift watch slots included in plan (0 = none). */
  maxMonitoredEvals: number;
}

// ── Usage ────────────────────────────────────────────────────────────

export interface BillingUsage {
  currentSeats: number;
  benchmarksThisMonth: number;
  datasetStorageUsedMb: number;
}

// ── Benchmark credits (UC-P.2, Flow 2.1) ───────────────────────────

/** Reason for a credit balance change. */
export const CREDIT_USAGE_REASONS = [
  "benchmark_run",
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
  "quick_compare",
  "quick_prompt",
  "payment_refund",
  "payment_dispute",
] as const;

/** Bought credits taken back, or returned, with their money. Not spending, unlike `refund` (a failed run). */
export const PAYMENT_REVERSAL_REASONS = ["payment_refund", "payment_dispute"] as const;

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
  createdBy?: ObjectId;
  models?: CreditSpendModelLine[];
  /** Charge row this refund reverses. */
  reversesUsageId?: ObjectId;
  /** Original spend reason, stored on refund rows so reports can net by activity. */
  spendReason?: CreditUsageReason;
}

export interface CreditLedgerWriteOptions {
  benchmarkId?: ObjectId;
  referenceId?: string;
  /** Names the payment these credits are for. Unique, so one payment can't add credits twice. */
  grantKey?: string;
  attribution?: CreditSpendAttribution;
}

/** Single credit transaction: amount is signed (negative = deduct, positive = add). */
export interface CreditUsageRecordDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  /** Signed: negative = deduction, positive = addition */
  amount: number;
  reason: CreditUsageReason;
  /** When reason is benchmark_run, link to benchmark. */
  benchmarkId?: ObjectId;
  /** Optional reference (e.g. Stripe payment id for top_up, or a run id). */
  referenceId?: string;
  /** Set on credits a payment bought, e.g. `stripe:invoice:in_123`. Unique (migration 051). */
  grantKey?: string;
  /** Run or job id for spend and refund rows. */
  activityId?: string;
  teamId?: ObjectId | null;
  /** Project id. */
  projectId?: ObjectId | null;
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
  /** Benchmark credit balance (consumable). Per org; deducted on run, added on top-up/plan allowance. */
  creditBalance: number;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  /** When true, subscription will not renew; access until currentPeriodEndsAt. */
  cancelAtPeriodEnd?: boolean;
  /** The lower plan this subscription moves to at its next renewal. */
  scheduledPlan?: OrganizationPlan | null;
  /** Buys a pack when the credit balance is at or below `threshold`. */
  autoTopOff?: {
    enabled: boolean;
    threshold: number;
    packId: string;
    /** Missing on settings saved while payments were simulated. */
    monthlyLimitUsd?: number;
    /** Who agreed to be charged, when, and to which words. Nothing is charged without it. */
    consent?: { userId: ObjectId; at: Date; text: string };
    /** The Stripe page (`cs_…`) where the customer is saving a card. Top-off turns on once they have. */
    awaitingCard?: string;
    /** Set when a charge failed; nothing more is charged until someone turns it on again. */
    paused?: { reason: AutoTopOffPause; at: Date };
    /** The month people were told the limit was reached. */
    limitReportedFor?: Date;
  };
  /** When billing admins were last told the balance passed each level. */
  creditAlerts?: { low?: Date; very_low?: Date };
  status: BillingAccountStatus;
  trialEndsAt?: Date;
  currentPeriodEndsAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ── Tier limit constants (SYS-10) ───────────────────────────────────

export type StoredBillingLimits = Partial<BillingLimits> & { maxProjects?: number };

/** Build tier limits from centralized plan config (project cap only; rest unlimited). */
function limitsForPlan(plan: OrganizationPlan): BillingLimits {
  const tier = getPlanTierConfig(plan);
  const unlimited = -1;
  return {
    maxProjects: tier.maxProjects,
    maxSeats: unlimited,
    maxTeams: unlimited,
    maxGoldenDatasets: unlimited,
    maxDatasetStorageMb: unlimited,
    maxBenchmarksPerMonth: 0,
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
    maxProjects:
      stored.maxProjects ?? stored.maxProjects ?? tier.maxProjects,
    maxGoldenDatasets: stored.maxGoldenDatasets ?? tier.maxGoldenDatasets,
    maxDatasetStorageMb:
      stored.maxDatasetStorageMb ?? tier.maxDatasetStorageMb,
    maxBenchmarksPerMonth:
      stored.maxBenchmarksPerMonth ?? tier.maxBenchmarksPerMonth,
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

/** A monthly limit stopped the charge. `balance` is what is left of the limit. */
export class CreditLimitReachedError extends InsufficientCreditsError {
  constructor(
    public readonly usage: CreditLimitUsage,
    required: number,
  ) {
    super(usage.left, required);
    const personal = usage.scope === "person";
    const left = `${usage.left.toLocaleString("en-US")} of ${personal ? "your" : "its"} ${usage.limit.toLocaleString("en-US")}`;
    this.message = `Monthly credit limit reached${personal ? "" : ` for the project "${usage.projectName}"`}: this needs ${required.toLocaleString("en-US")} and ${left} are left this month. Ask an organization admin for more.`;
    this.name = "CreditLimitReachedError";
  }
}

export class CreditBalanceUnchangedError extends Error {
  constructor(public readonly balance: number) {
    super(`The balance is already ${balance.toLocaleString("en-US")} credits.`);
    this.name = "CreditBalanceUnchangedError";
  }
}

// ── Credit usage history filters ─────────────────────────────────────

export interface CreditUsageHistoryFilters {
  limit?: number;
  offset?: number;
  from?: Date;
  to?: Date;
  benchmarkId?: ObjectId;
  referenceId?: string;
  reason?: CreditUsageReason;
}
