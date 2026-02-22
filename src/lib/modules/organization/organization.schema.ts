import type { ObjectId } from "mongodb";

// ── Collection ───────────────────────────────────────────────────────

export const ORGANIZATIONS_COLLECTION = "organizations";

// ── Plan types ───────────────────────────────────────────────────────

export type OrganizationPlan = "free" | "team" | "platform" | "enterprise";
export type OrganizationStatus = "active" | "suspended" | "deactivated";

// ── Settings ─────────────────────────────────────────────────────────

export interface OrganizationSettings {
  industry?: string;
  size?: string;
  region?: string;
  timezone?: string;
  defaultPresetConfig: Record<string, unknown>;
  complianceRequirements: string[];
  budgetThresholds: Record<string, number>;
}

// ── Document ─────────────────────────────────────────────────────────

export interface OrganizationDocument {
  _id: ObjectId;
  name: string;
  slug: string;
  ownerId: ObjectId | null;
  plan: OrganizationPlan;
  settings: OrganizationSettings;
  featureFlags: Record<string, boolean>;
  status: OrganizationStatus;
  createdAt: Date;
  updatedAt: Date;
}

// ── Input types ──────────────────────────────────────────────────────

export interface CreateOrganizationInput {
  name: string;
  slug: string;
  plan: OrganizationPlan;
  ownerEmail: string;
  settings?: Partial<OrganizationSettings>;
}

export interface UpdateOrganizationInput {
  name?: string;
  settings?: Partial<OrganizationSettings>;
  featureFlags?: Record<string, boolean>;
}

// ── Default feature flags per tier (from SYS-9) ─────────────────────

const BASE_FLAGS: Record<string, boolean> = {
  enableModelRegistry: true,
  enablePresets: true,
  enableThreeTierRecommendations: true,
  enableGoldenDatasets: false,
  enableCustomEvaluation: false,
  enableTcoDashboard: false,
  enableCostGuardrails: false,
  enableDriftMonitoring: false,
  enableCompliancePolicies: false,
  enableComplianceDashboard: false,
  enableAuditExport: false,
  enableSsoSaml: false,
  enableCustomRoles: false,
  enableApiAccess: false,
};

export const DEFAULT_FEATURE_FLAGS: Record<
  OrganizationPlan,
  Record<string, boolean>
> = {
  free: { ...BASE_FLAGS },
  team: {
    ...BASE_FLAGS,
    enableGoldenDatasets: true,
    enableCustomEvaluation: true,
    enableApiAccess: true,
  },
  platform: {
    ...BASE_FLAGS,
    enableGoldenDatasets: true,
    enableCustomEvaluation: true,
    enableApiAccess: true,
    enableTcoDashboard: true,
    enableCostGuardrails: true,
    enableDriftMonitoring: true,
  },
  enterprise: {
    ...BASE_FLAGS,
    enableGoldenDatasets: true,
    enableCustomEvaluation: true,
    enableApiAccess: true,
    enableTcoDashboard: true,
    enableCostGuardrails: true,
    enableDriftMonitoring: true,
    enableCompliancePolicies: true,
    enableComplianceDashboard: true,
    enableAuditExport: true,
    enableSsoSaml: true,
    enableCustomRoles: true,
  },
};

// ── Default billing tier limits ──────────────────────────────────────

export interface BillingTierLimits {
  maxSeats: number;
  maxEvaluationsPerMonth: number;
  maxDatasetStorageMb: number;
  maxProjectsPerTeam: number;
}

export const DEFAULT_BILLING_LIMITS: Record<
  OrganizationPlan,
  BillingTierLimits
> = {
  free: {
    maxSeats: 5,
    maxEvaluationsPerMonth: 10,
    maxDatasetStorageMb: 100,
    maxProjectsPerTeam: 3,
  },
  team: {
    maxSeats: 25,
    maxEvaluationsPerMonth: 100,
    maxDatasetStorageMb: 1024,
    maxProjectsPerTeam: 10,
  },
  platform: {
    maxSeats: 100,
    maxEvaluationsPerMonth: 500,
    maxDatasetStorageMb: 10240,
    maxProjectsPerTeam: 50,
  },
  enterprise: {
    maxSeats: -1,
    maxEvaluationsPerMonth: -1,
    maxDatasetStorageMb: -1,
    maxProjectsPerTeam: -1,
  },
};

// ── Default settings ─────────────────────────────────────────────────

export const DEFAULT_SETTINGS: OrganizationSettings = {
  defaultPresetConfig: {},
  complianceRequirements: [],
  budgetThresholds: {},
};
