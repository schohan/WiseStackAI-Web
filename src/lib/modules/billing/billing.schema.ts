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
  maxPresets: number;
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

// ── Document ─────────────────────────────────────────────────────────

export interface BillingAccountDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  plan: OrganizationPlan;
  limits: BillingLimits;
  usage: BillingUsage;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  status: BillingAccountStatus;
  trialEndsAt?: Date;
  currentPeriodEndsAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ── Tier limit constants (SYS-10) ───────────────────────────────────

export const TIER_LIMITS: Record<OrganizationPlan, BillingLimits> = {
  free: {
    maxSeats: 2,
    maxTeams: 1,
    maxProjectsPerTeam: 2,
    maxPresets: 3,
    maxGoldenDatasets: 0,
    maxDatasetStorageMb: 0,
    maxEvaluationsPerMonth: 0,
    maxRecommendationsPerMonth: 5,
  },
  team: {
    maxSeats: 10,
    maxTeams: 3,
    maxProjectsPerTeam: 10,
    maxPresets: -1,
    maxGoldenDatasets: 5,
    maxDatasetStorageMb: 100,
    maxEvaluationsPerMonth: 50,
    maxRecommendationsPerMonth: -1,
  },
  platform: {
    maxSeats: 50,
    maxTeams: 10,
    maxProjectsPerTeam: 25,
    maxPresets: -1,
    maxGoldenDatasets: 25,
    maxDatasetStorageMb: 1024,
    maxEvaluationsPerMonth: 200,
    maxRecommendationsPerMonth: -1,
  },
  enterprise: {
    maxSeats: -1,
    maxTeams: -1,
    maxProjectsPerTeam: -1,
    maxPresets: -1,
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
