import { type Db, ObjectId } from "mongodb";
import { OrganizationService } from "../organization/organization.service";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import {
  DEFAULT_AUDIT_LOG_RETENTION_WEEKS,
  normalizeOrganizationPlan,
  resolveAuditLogRetentionWeeks,
  type OrganizationDocument,
  type OrganizationOperationalSettings,
} from "../organization/organization.schema";
import { SystemConfigService } from "../system-config/system-config.service";
import {
  FEATURE_FLAG_KEYS,
  PLATFORM_DEFAULTS,
  type FeatureFlagKey,
  type FeatureFlagKind,
  type FeatureReleaseMode,
  ConfigValidationError,
} from "../system-config/system-config.schema";

export interface OperationalFlagState {
  key: FeatureFlagKey;
  label: string;
  kind: FeatureFlagKind;
  planDefault: boolean;
  /** Null when no global release row is stored. */
  platformMode: FeatureReleaseMode | null;
  /** Value of "use platform setting" before a per-tenant force on/off. */
  platformEnabled: boolean;
  override: boolean | null;
  effective: boolean;
}

export interface OperationalNumberState {
  planOrPlatformDefault: number;
  override: number | null;
  effective: number;
}

export interface OperationalStringState {
  planOrPlatformDefault: string;
  override: string | null;
  effective: string;
}

export interface OrganizationOperationalView {
  auditLogRetention: {
    planDefault: number;
    override: number | null;
    effective: number;
  };
  /** Null keeps case files until they are deleted. */
  fileRetentionDays: number | null;
  /** Set while audit entries must not be purged. */
  auditLegalHold: { since: string; setBy: string; reason: string } | null;
  featureFlags: OperationalFlagState[];
  apiRateLimitPerMinute: OperationalNumberState;
  maintenanceWindowCron: OperationalStringState;
}

export interface UpdateOrganizationOperationalInput {
  /** Positive weeks to override; null clears override. */
  auditLogRetentionWeeks?: number | null;
  /** Positive days to keep case files; null keeps them. */
  fileRetentionDays?: number | null;
  /** `{ reason }` puts the org on legal hold; null releases it. */
  auditLegalHold?: { reason: string } | null;
  /** Per-flag boolean override; null clears that org override. */
  featureFlags?: Partial<Record<FeatureFlagKey, boolean | null>>;
  /** Positive integer override; null clears. */
  apiRateLimitPerMinute?: number | null;
  /** Cron string override; null clears. Empty string is a valid override. */
  maintenanceWindowCron?: string | null;
}

interface OperationalContext {
  headers: Headers;
  actorId: ObjectId;
}

export async function buildOrganizationOperationalView(
  db: Db,
  org: OrganizationDocument,
): Promise<OrganizationOperationalView> {
  const config = new SystemConfigService(db);
  const storedPlan = typeof org.plan === "string" ? org.plan : "free";
  const plan = normalizeOrganizationPlan(storedPlan);
  const planDefaultRetention =
    storedPlan in DEFAULT_AUDIT_LOG_RETENTION_WEEKS
      ? DEFAULT_AUDIT_LOG_RETENTION_WEEKS[storedPlan as keyof typeof DEFAULT_AUDIT_LOG_RETENTION_WEEKS]
      : DEFAULT_AUDIT_LOG_RETENTION_WEEKS[plan];
  const retentionOverride = org.settings?.operational?.auditLogRetentionWeeks;
  const overrideWeeks =
    typeof retentionOverride === "number" &&
    Number.isFinite(retentionOverride) &&
    retentionOverride > 0
      ? Math.floor(retentionOverride)
      : null;

  const featureFlags: OperationalFlagState[] = (
    await config.resolveFeatureFlagsForOrg(org._id)
  ).map((flag) => ({
    key: flag.key,
    label: flag.label,
    kind: flag.kind,
    planDefault: flag.planDefault,
    platformMode: flag.platformMode,
    platformEnabled: flag.platformEnabled,
    override: flag.override,
    effective: flag.effective,
  }));

  const rate = await resolveNumberConfig(
    config,
    org,
    "apiRateLimitPerMinute",
    PLATFORM_DEFAULTS.apiRateLimitPerMinute,
  );
  const maintenance = await resolveStringConfig(
    config,
    org,
    "maintenanceWindowCron",
    PLATFORM_DEFAULTS.maintenanceWindowCron,
  );

  return {
    auditLogRetention: {
      planDefault: planDefaultRetention,
      override: overrideWeeks,
      effective: resolveAuditLogRetentionWeeks(org),
    },
    fileRetentionDays: positiveInteger(org.settings?.operational?.fileRetentionDays),
    auditLegalHold: org.settings?.operational?.auditLegalHold
      ? {
          since: new Date(org.settings.operational.auditLegalHold.since).toISOString(),
          setBy: org.settings.operational.auditLegalHold.setBy,
          reason: org.settings.operational.auditLegalHold.reason,
        }
      : null,
    featureFlags,
    apiRateLimitPerMinute: rate,
    maintenanceWindowCron: maintenance,
  };
}

export async function updateOrganizationOperational(
  db: Db,
  orgId: ObjectId,
  input: UpdateOrganizationOperationalInput,
  ctx: OperationalContext,
): Promise<OrganizationOperationalView> {
  const orgService = new OrganizationService(db);
  const config = new SystemConfigService(db);

  const org = await orgService.getOrganization(orgId);
  if (!org) {
    throw new OrgOperationalNotFoundError(orgId.toString());
  }

  validateOperationalInput(input);

  if (input.auditLogRetentionWeeks !== undefined || input.fileRetentionDays !== undefined || input.auditLegalHold !== undefined) {
    const operational: OrganizationOperationalSettings = {
      ...(org.settings?.operational ?? {}),
    };
    if (input.auditLogRetentionWeeks === null) {
      delete operational.auditLogRetentionWeeks;
    } else if (input.auditLogRetentionWeeks !== undefined) {
      operational.auditLogRetentionWeeks = input.auditLogRetentionWeeks;
    }
    if (input.fileRetentionDays === null) {
      delete operational.fileRetentionDays;
    } else if (input.fileRetentionDays !== undefined) {
      operational.fileRetentionDays = input.fileRetentionDays;
    }
    const holdBefore = operational.auditLegalHold ?? null;
    if (input.auditLegalHold === null) {
      delete operational.auditLegalHold;
    } else if (input.auditLegalHold !== undefined) {
      operational.auditLegalHold = {
        since: holdBefore?.since ?? new Date(),
        setBy: ctx.actorId.toString(),
        reason: input.auditLegalHold.reason.trim(),
      };
    }
    if (input.auditLegalHold !== undefined) {
      await new AuditLogRepository(db).log(
        createAuditEntry({
          organizationId: orgId,
          actor: { userId: ctx.actorId, type: "user" },
          action: "audit.legal_hold",
          resourceType: "organization",
          resourceId: orgId,
          before: { hold: holdBefore },
          after: { hold: operational.auditLegalHold ?? null },
          headers: ctx.headers,
        }),
      );
    }
    await orgService.updateOrganization(
      orgId,
      { settings: { operational } },
      ctx,
    );
  }

  const scopeId = orgId.toString();

  if (input.featureFlags) {
    for (const key of FEATURE_FLAG_KEYS) {
      if (!(key in input.featureFlags)) continue;
      const value = input.featureFlags[key];
      if (value === null) {
        await config.deleteConfig(key, "org", scopeId, ctx);
      } else if (typeof value === "boolean") {
        await config.setConfig(
          {
            key,
            value,
            valueType: "boolean",
            scope: "org",
            scopeId,
            description: `Org override for ${key}`,
          },
          ctx,
        );
      }
    }
  }

  if (input.apiRateLimitPerMinute !== undefined) {
    await upsertOrClearNumber(
      config,
      "apiRateLimitPerMinute",
      input.apiRateLimitPerMinute,
      scopeId,
      ctx,
    );
  }

  if (input.maintenanceWindowCron !== undefined) {
    await upsertOrClearString(
      config,
      "maintenanceWindowCron",
      input.maintenanceWindowCron,
      scopeId,
      ctx,
    );
  }

  const refreshed = await orgService.getOrganization(orgId);
  if (!refreshed) {
    throw new OrgOperationalNotFoundError(orgId.toString());
  }
  return buildOrganizationOperationalView(db, refreshed);
}

export class OrgOperationalNotFoundError extends Error {
  constructor(orgId: string) {
    super(`Organization not found: ${orgId}`);
    this.name = "OrgOperationalNotFoundError";
  }
}

function positiveInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

function validateOperationalInput(input: UpdateOrganizationOperationalInput): void {
  if (input.auditLegalHold && (typeof input.auditLegalHold.reason !== "string" || input.auditLegalHold.reason.trim().length < 5)) {
    throw new ConfigValidationError("A legal hold needs a reason of at least 5 characters");
  }
  if (input.fileRetentionDays !== undefined && input.fileRetentionDays !== null && positiveInteger(input.fileRetentionDays) === null) {
    throw new ConfigValidationError("fileRetentionDays must be a positive integer or null");
  }
  if (input.auditLogRetentionWeeks !== undefined && input.auditLogRetentionWeeks !== null) {
    if (
      typeof input.auditLogRetentionWeeks !== "number" ||
      !Number.isFinite(input.auditLogRetentionWeeks) ||
      input.auditLogRetentionWeeks < 1 ||
      !Number.isInteger(input.auditLogRetentionWeeks)
    ) {
      throw new ConfigValidationError(
        "auditLogRetentionWeeks must be a positive integer or null",
      );
    }
  }

  if (input.featureFlags) {
    for (const [key, value] of Object.entries(input.featureFlags)) {
      if (!FEATURE_FLAG_KEYS.includes(key as FeatureFlagKey)) {
        throw new ConfigValidationError(`Unknown feature flag: ${key}`);
      }
      if (value !== null && typeof value !== "boolean") {
        throw new ConfigValidationError(
          `featureFlags.${key} must be a boolean or null`,
        );
      }
    }
  }

  if (
    input.apiRateLimitPerMinute !== undefined &&
    input.apiRateLimitPerMinute !== null
  ) {
    if (
      typeof input.apiRateLimitPerMinute !== "number" ||
      !Number.isInteger(input.apiRateLimitPerMinute) ||
      input.apiRateLimitPerMinute < 1
    ) {
      throw new ConfigValidationError(
        "apiRateLimitPerMinute must be a positive integer or null",
      );
    }
  }

  if (
    input.maintenanceWindowCron !== undefined &&
    input.maintenanceWindowCron !== null &&
    typeof input.maintenanceWindowCron !== "string"
  ) {
    throw new ConfigValidationError(
      "maintenanceWindowCron must be a string or null",
    );
  }

  const hasField =
    input.auditLogRetentionWeeks !== undefined ||
    input.featureFlags !== undefined ||
    input.apiRateLimitPerMinute !== undefined ||
    input.maintenanceWindowCron !== undefined;
  if (!hasField) {
    throw new ConfigValidationError("No operational fields provided");
  }
}

async function resolveNumberConfig(
  config: SystemConfigService,
  org: OrganizationDocument,
  key: "apiRateLimitPerMinute",
  platformDefault: number,
): Promise<OperationalNumberState> {
  const scopeId = org._id.toString();
  const orgEntry = await config.getByKey(key, "org", scopeId);
  const override =
    orgEntry && typeof orgEntry.value === "number" ? orgEntry.value : null;

  const plan = normalizeOrganizationPlan(
    typeof org.plan === "string" ? org.plan : "free",
  );
  const tierEntry = await config.getByKey(key, "tier", plan);
  const globalEntry = await config.getByKey(key, "global");
  const planOrPlatformDefault =
    typeof tierEntry?.value === "number"
      ? tierEntry.value
      : typeof globalEntry?.value === "number"
        ? globalEntry.value
        : platformDefault;

  return {
    planOrPlatformDefault,
    override,
    effective: override ?? planOrPlatformDefault,
  };
}

async function resolveStringConfig(
  config: SystemConfigService,
  org: OrganizationDocument,
  key: "maintenanceWindowCron",
  platformDefault: string,
): Promise<OperationalStringState> {
  const scopeId = org._id.toString();
  const orgEntry = await config.getByKey(key, "org", scopeId);
  const override =
    orgEntry && typeof orgEntry.value === "string" ? orgEntry.value : null;

  const plan = normalizeOrganizationPlan(
    typeof org.plan === "string" ? org.plan : "free",
  );
  const tierEntry = await config.getByKey(key, "tier", plan);
  const globalEntry = await config.getByKey(key, "global");
  const planOrPlatformDefault =
    typeof tierEntry?.value === "string"
      ? tierEntry.value
      : typeof globalEntry?.value === "string"
        ? globalEntry.value
        : platformDefault;

  return {
    planOrPlatformDefault,
    override,
    effective: override ?? planOrPlatformDefault,
  };
}

async function upsertOrClearNumber(
  config: SystemConfigService,
  key: "apiRateLimitPerMinute",
  value: number | null,
  scopeId: string,
  ctx: OperationalContext,
): Promise<void> {
  if (value === null) {
    await config.deleteConfig(key, "org", scopeId, ctx);
    return;
  }
  await config.setConfig(
    {
      key,
      value,
      valueType: "number",
      scope: "org",
      scopeId,
      description: `Org override for ${key}`,
    },
    ctx,
  );
}

async function upsertOrClearString(
  config: SystemConfigService,
  key: "maintenanceWindowCron",
  value: string | null,
  scopeId: string,
  ctx: OperationalContext,
): Promise<void> {
  if (value === null) {
    await config.deleteConfig(key, "org", scopeId, ctx);
    return;
  }
  await config.setConfig(
    {
      key,
      value,
      valueType: "string",
      scope: "org",
      scopeId,
      description: `Org override for ${key}`,
    },
    ctx,
  );
}
