import type { ObjectId } from "mongodb";
import type { OrganizationPlan } from "../organization/organization.schema";

// ── Collection ───────────────────────────────────────────────────────

export const SYSTEM_CONFIG_COLLECTION = "systemConfig";

// ── Value & scope types ──────────────────────────────────────────────

export type ConfigValueType = "string" | "number" | "boolean" | "json";
export type ConfigScope = "global" | "tier" | "org";

// ── Document ─────────────────────────────────────────────────────────

export interface SystemConfigDocument {
  _id: ObjectId;
  key: string;
  value: unknown;
  valueType: ConfigValueType;
  scope: ConfigScope;
  scopeId?: string;
  description: string;
  updatedBy: ObjectId;
  updatedAt: Date;
}

// ── Input types ──────────────────────────────────────────────────────

export interface UpsertConfigInput {
  key: string;
  value: unknown;
  valueType: ConfigValueType;
  scope: ConfigScope;
  scopeId?: string;
  description?: string;
}

// ── Feature flag keys ────────────────────────────────────────────────

export const FEATURE_FLAG_KEYS = [
  "enableModelRegistry",
  "enablePresets",
  "enableGoldenDatasets",
  "enableCustomEvaluation",
  "enableModelTrials",
  "enableThreeTierRecommendations",
  "enableTcoDashboard",
  "enableCostGuardrails",
  "enableDriftMonitoring",
  "enableCompliancePolicies",
  "enableComplianceDashboard",
  "enableAuditExport",
  "enableSsoSaml",
  "enableCustomRoles",
  "enableApiAccess",
] as const;

export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number];

// ── Default feature flags per tier (SYS-9) ──────────────────────────

const BASE_FLAGS: Record<FeatureFlagKey, boolean> = {
  enableModelRegistry: true,
  enablePresets: true,
  enableThreeTierRecommendations: true,
  enableGoldenDatasets: false,
  enableCustomEvaluation: false,
  enableModelTrials: false,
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
  Record<FeatureFlagKey, boolean>
> = {
  free: { ...BASE_FLAGS },
  team: {
    ...BASE_FLAGS,
    enableGoldenDatasets: true,
    enableCustomEvaluation: true,
    enableModelTrials: true,
    enableApiAccess: true,
  },
  platform: {
    ...BASE_FLAGS,
    enableGoldenDatasets: true,
    enableCustomEvaluation: true,
    enableModelTrials: true,
    enableApiAccess: true,
    enableTcoDashboard: true,
    enableCostGuardrails: true,
    enableDriftMonitoring: true,
  },
  enterprise: {
    ...BASE_FLAGS,
    enableGoldenDatasets: true,
    enableCustomEvaluation: true,
    enableModelTrials: true,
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

// ── Platform default constants ───────────────────────────────────────

export const PLATFORM_DEFAULTS = {
  evaluationTimeoutMs: 300_000,
  maxConcurrentEvaluationsPerOrg: 5,
  maxGoldenDatasetSizeMb: 100,
  apiRateLimitPerMinute: 60,
  maintenanceWindowCron: "",
} as const;

export type PlatformDefaultKey = keyof typeof PLATFORM_DEFAULTS;

// ── Tier descriptions (used for seed readability) ────────────────────

export const BILLING_TIERS: OrganizationPlan[] = [
  "free",
  "team",
  "platform",
  "enterprise",
];

// ── Error classes ────────────────────────────────────────────────────

export class ConfigNotFoundError extends Error {
  constructor(key: string) {
    super(`Config key "${key}" not found`);
    this.name = "ConfigNotFoundError";
  }
}

export class ConfigValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigValidationError";
  }
}
