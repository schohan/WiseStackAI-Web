import type { ObjectId } from "mongodb";
import {
  DEFAULT_FEATURE_FLAGS as ORGANIZATION_PLAN_FLAGS,
  type OrganizationPlan,
} from "../organization/organization.schema";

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
  "enableModelMatcher",
  "enableThreeTierRecommendations",
  "enableTcoDashboard",
  "enableCostGuardrails",
  "enableDriftMonitoring",
  "enableCompliancePolicies",
  "enableComplianceDashboard",
  "enableAuditExport",
  "enableEnterpriseReports",
  "enableWebhooks",
  "enableSsoSaml",
  "enableCustomRoles",
  "enableApiAccess",
] as const;

export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number];

// ── Default feature flags per tier (SYS-9) ──────────────────────────
// Current plan ids live on the organization schema. This map used to key
// flags as free/team/platform/enterprise, so starter and growth resolved
// to no defaults and enableModelMatcher stayed off.

function tierFlags(plan: OrganizationPlan): Record<FeatureFlagKey, boolean> {
  const source = ORGANIZATION_PLAN_FLAGS[plan];
  return Object.fromEntries(
    FEATURE_FLAG_KEYS.map((key) => [key, source[key] === true]),
  ) as Record<FeatureFlagKey, boolean>;
}

export const DEFAULT_FEATURE_FLAGS: Record<
  OrganizationPlan,
  Record<FeatureFlagKey, boolean>
> = {
  free: tierFlags("free"),
  starter: tierFlags("starter"),
  growth: tierFlags("growth"),
  business: tierFlags("business"),
  enterprise: tierFlags("enterprise"),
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
  "starter",
  "growth",
  "business",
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
