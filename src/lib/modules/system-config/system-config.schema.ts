import type { ObjectId } from "mongodb";
import { DEFAULT_ATTACHMENT_LIMITS } from "../../quick-compare-rules";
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
  "enableCustomBenchmark",
  "enableQuickCompare",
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

/** Plan flags are on for every plan by default. Release flags stay off until a superadmin opens them. */
export type FeatureFlagKind = "plan" | "release";

export type FeatureReleaseMode = "off" | "selected" | "all";

export interface FeatureReleaseConfig {
  mode: FeatureReleaseMode;
  tenantIds: string[];
}

export interface FeatureFlagDefinition {
  key: FeatureFlagKey;
  label: string;
  kind: FeatureFlagKind;
}

/**
 * Canary features, off for every tenant until a superadmin opens them.
 * Drift monitoring is the only one: its scanner is not finished.
 * Everything else is on for every plan; credits gate paid actions.
 */
export const RELEASE_FEATURE_FLAG_KEYS = [
  "enableDriftMonitoring",
] as const satisfies readonly FeatureFlagKey[];

const FEATURE_FLAG_LABELS: Record<FeatureFlagKey, string> = {
  enableModelRegistry: "Model Registry",
  enablePresets: "Projects",
  enableGoldenDatasets: "Golden Datasets",
  enableCustomBenchmark: "Benchmarks",
  enableQuickCompare: "Quick Compare",
  enableThreeTierRecommendations: "Three-tier Recommendations",
  enableTcoDashboard: "Planning",
  enableCostGuardrails: "Cost Guardrails",
  enableDriftMonitoring: "Benchmark Drift Monitoring",
  enableCompliancePolicies: "Compliance Policies",
  enableComplianceDashboard: "Compliance Dashboard",
  enableAuditExport: "Audit Export",
  enableEnterpriseReports: "Enterprise Reports",
  enableWebhooks: "Webhooks",
  enableSsoSaml: "SSO / SAML",
  enableCustomRoles: "Custom Roles",
  enableApiAccess: "API Access",
};

const RELEASE_FEATURE_FLAG_SET = new Set<string>(RELEASE_FEATURE_FLAG_KEYS);

export function isReleaseFeatureFlag(key: FeatureFlagKey): boolean {
  return RELEASE_FEATURE_FLAG_SET.has(key);
}

export function featureFlagLabel(key: FeatureFlagKey): string {
  return FEATURE_FLAG_LABELS[key];
}

/** Release features first, then the remaining catalog in declaration order. */
export function featureFlagCatalog(): FeatureFlagDefinition[] {
  const release = RELEASE_FEATURE_FLAG_KEYS.map((key) => ({
    key,
    label: FEATURE_FLAG_LABELS[key],
    kind: "release" as const,
  }));
  const plan = FEATURE_FLAG_KEYS.filter((key) => !RELEASE_FEATURE_FLAG_SET.has(key)).map(
    (key) => ({
      key,
      label: FEATURE_FLAG_LABELS[key],
      kind: "plan" as const,
    }),
  );
  return [...release, ...plan];
}

export function parseFeatureReleaseConfig(value: unknown): FeatureReleaseConfig | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as { mode?: unknown; tenantIds?: unknown };
  if (record.mode !== "off" && record.mode !== "selected" && record.mode !== "all") {
    return null;
  }
  const tenantIds = Array.isArray(record.tenantIds)
    ? [
        ...new Set(
          record.tenantIds
            .filter((id): id is string => typeof id === "string" && /^[a-f0-9]{24}$/i.test(id))
            .map((id) => id.toLowerCase()),
        ),
      ]
    : [];
  return { mode: record.mode, tenantIds };
}

/**
 * Org override wins. A global release row then applies to every tenant.
 * With no global row, release flags are off and plan flags keep the plan
 * default (including a tier override).
 */
export function resolveFeatureFlag(input: {
  key: FeatureFlagKey;
  planDefault: boolean;
  tierOverride?: boolean;
  release: FeatureReleaseConfig | null;
  orgOverride?: boolean;
  orgId: string;
}): boolean {
  if (typeof input.orgOverride === "boolean") return input.orgOverride;
  if (input.release) {
    if (input.release.mode === "all") return true;
    if (input.release.mode === "selected") {
      return input.release.tenantIds.includes(input.orgId);
    }
    return false;
  }
  if (isReleaseFeatureFlag(input.key)) return false;
  if (typeof input.tierOverride === "boolean") return input.tierOverride;
  return input.planDefault;
}

// ── Default feature flags per tier (SYS-9) ──────────────────────────
// Current plan ids live on the organization schema. This map used to key
// flags as free/team/platform/enterprise, so starter and growth resolved
// to no defaults and enableQuickCompare stayed off.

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
  benchmarkTimeoutMs: 300_000,
  maxConcurrentBenchmarksPerOrg: 5,
  maxGoldenDatasetSizeMb: 100,
  apiRateLimitPerMinute: 60,
  maintenanceWindowCron: "",
  /** Files one comparison (Quick Compare) can send with its prompt. */
  maxQuickCompareAttachments: DEFAULT_ATTACHMENT_LIMITS.maxFiles,
  /** Total size of those files, in MB. */
  maxQuickCompareAttachmentsTotalMb: DEFAULT_ATTACHMENT_LIMITS.maxTotalBytes / (1024 * 1024),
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
