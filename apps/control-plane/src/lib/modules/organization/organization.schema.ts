import type { ObjectId } from "mongodb";

// ── Collection ───────────────────────────────────────────────────────

export const ORGANIZATIONS_COLLECTION = "organizations";

// ── Plan types ───────────────────────────────────────────────────────

export type OrganizationPlan =
  | "free"
  | "starter"
  | "growth"
  | "business"
  | "enterprise";

/** @deprecated Legacy plan ids — normalized on read via normalizeOrganizationPlan. */
export type LegacyOrganizationPlan = "team" | "platform";

const LEGACY_PLAN_ALIASES: Record<string, OrganizationPlan> = {
  team: "starter",
  platform: "growth",
  business: "growth",
};

const VALID_PLANS = new Set<string>([
  "free",
  "starter",
  "growth",
  "business",
  "enterprise",
  ...Object.keys(LEGACY_PLAN_ALIASES),
]);

/** Map stored plan (including legacy team/platform) to current tier id. */
export function normalizeOrganizationPlan(plan: string): OrganizationPlan {
  if (plan in LEGACY_PLAN_ALIASES) {
    return LEGACY_PLAN_ALIASES[plan];
  }
  if (VALID_PLANS.has(plan)) {
    return plan as OrganizationPlan;
  }
  return "free";
}

export function isOrganizationPlan(plan: string): plan is OrganizationPlan {
  return VALID_PLANS.has(plan);
}

export type OrganizationStatus = "active" | "suspended" | "deactivated";

// ── Settings ─────────────────────────────────────────────────────────

/** Superadmin-tunable operational knobs stored on the org document. */
export interface OrganizationOperationalSettings {
  /**
   * Override for audit log retention in weeks.
   * Absent or null → use plan default from DEFAULT_AUDIT_LOG_RETENTION_WEEKS.
   */
  auditLogRetentionWeeks?: number | null;
  /**
   * Days to keep files attached to test cases and Quick Compares. Absent or null keeps them
   * until they are deleted; expired files are removed from storage by the maintenance worker.
   */
  fileRetentionDays?: number | null;
  /** While set, audit entries are never purged, whatever the retention says. Superadmin only. */
  auditLegalHold?: { since: Date; setBy: string; reason: string } | null;
}

export interface OrganizationSettings {
  industry?: string;
  size?: string;
  region?: string;
  timezone?: string;
  defaultPresetConfig: Record<string, unknown>;
  complianceRequirements: string[];
  budgetThresholds: Record<string, number>;
  /** Platform/ops overrides; not editable by org admins. */
  operational?: OrganizationOperationalSettings;
}

/** Plan-tier defaults for audit log retention (weeks). */
export const DEFAULT_AUDIT_LOG_RETENTION_WEEKS: Record<OrganizationPlan, number> =
  {
    free: 1,
    starter: 2,
    growth: 4,
    business: 12,
    enterprise: 26,
  };

/**
 * Effective audit retention weeks for an org.
 * Override wins when set to a positive integer; otherwise plan default.
 * Uses the stored plan id when it has an entry (e.g. business → 12 weeks);
 * legacy aliases (team/platform) fall through normalizeOrganizationPlan.
 */
/** Enterprise audit logs are kept at least this long, whatever an override says. */
export const ENTERPRISE_AUDIT_RETENTION_FLOOR_WEEKS = 52;

export function resolveAuditLogRetentionWeeks(org: {
  plan: string;
  settings?: { operational?: OrganizationOperationalSettings } | null;
}): number {
  const weeks = configuredAuditLogRetentionWeeks(org);
  return normalizeOrganizationPlan(org.plan) === "enterprise"
    ? Math.max(weeks, ENTERPRISE_AUDIT_RETENTION_FLOOR_WEEKS)
    : weeks;
}

function configuredAuditLogRetentionWeeks(org: {
  plan: string;
  settings?: { operational?: OrganizationOperationalSettings } | null;
}): number {
  const override = org.settings?.operational?.auditLogRetentionWeeks;
  if (
    typeof override === "number" &&
    Number.isFinite(override) &&
    override > 0
  ) {
    return Math.floor(override);
  }
  if (org.plan in DEFAULT_AUDIT_LOG_RETENTION_WEEKS) {
    return DEFAULT_AUDIT_LOG_RETENTION_WEEKS[org.plan as OrganizationPlan];
  }
  const plan = normalizeOrganizationPlan(org.plan);
  return DEFAULT_AUDIT_LOG_RETENTION_WEEKS[plan];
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
  enableCustomBenchmark: false,
  enableQuickCompare: false,
  enableTcoDashboard: false,
  enableCostGuardrails: false,
  enableDriftMonitoring: false,
  enableCompliancePolicies: false,
  enableComplianceDashboard: false,
  enableAuditExport: false,
  enableEnterpriseReports: false,
  enableWebhooks: false,
  enableSsoSaml: false,
  enableCustomRoles: false,
  enableApiAccess: false,
};

export const DEFAULT_FEATURE_FLAGS: Record<
  OrganizationPlan,
  Record<string, boolean>
> = {
  free: { ...BASE_FLAGS },
  starter: {
    ...BASE_FLAGS,
    enableGoldenDatasets: true,
    enableCustomBenchmark: true,
    enableQuickCompare: true,
    enableApiAccess: true,
    enableDriftMonitoring: true,
  },
  growth: {
    ...BASE_FLAGS,
    enableGoldenDatasets: true,
    enableCustomBenchmark: true,
    enableQuickCompare: true,
    enableApiAccess: true,
    enableDriftMonitoring: true,
  },
  business: {
    ...BASE_FLAGS,
    enableGoldenDatasets: true,
    enableCustomBenchmark: true,
    enableQuickCompare: true,
    enableApiAccess: true,
    enableTcoDashboard: true,
    enableCostGuardrails: true,
    enableDriftMonitoring: true,
    enableWebhooks: true,
  },
  enterprise: {
    ...BASE_FLAGS,
    enableGoldenDatasets: true,
    enableCustomBenchmark: true,
    enableQuickCompare: true,
    enableApiAccess: true,
    enableTcoDashboard: true,
    enableCostGuardrails: true,
    enableDriftMonitoring: true,
    enableCompliancePolicies: true,
    enableComplianceDashboard: true,
    enableAuditExport: true,
    enableEnterpriseReports: true,
    enableWebhooks: true,
    enableSsoSaml: true,
    enableCustomRoles: true,
  },
};

// ── Default billing tier limits ──────────────────────────────────────

export interface BillingTierLimits {
  maxSeats: number;
  maxBenchmarksPerMonth: number;
  maxDatasetStorageMb: number;
  maxProjectsPerTeam: number;
}

export const DEFAULT_BILLING_LIMITS: Record<
  OrganizationPlan,
  BillingTierLimits
> = {
  free: {
    maxSeats: 3,
    maxBenchmarksPerMonth: 0,
    maxDatasetStorageMb: 1024,
    maxProjectsPerTeam: 3,
  },
  starter: {
    maxSeats: -1,
    maxBenchmarksPerMonth: 0,
    maxDatasetStorageMb: 5120,
    maxProjectsPerTeam: -1,
  },
  growth: {
    maxSeats: -1,
    maxBenchmarksPerMonth: 0,
    maxDatasetStorageMb: 51200,
    maxProjectsPerTeam: -1,
  },
  business: {
    maxSeats: -1,
    maxBenchmarksPerMonth: 0,
    maxDatasetStorageMb: 256000,
    maxProjectsPerTeam: -1,
  },
  enterprise: {
    maxSeats: -1,
    maxBenchmarksPerMonth: -1,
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
