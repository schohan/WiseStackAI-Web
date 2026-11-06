import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import type { OrganizationDocument } from "../organization/organization.schema";
import {
  ORGANIZATIONS_COLLECTION,
  normalizeOrganizationPlan,
} from "../organization/organization.schema";
import { SystemConfigRepository } from "./system-config.repository";
import {
  DEFAULT_FEATURE_FLAGS,
  FEATURE_FLAG_KEYS,
  SYSTEM_CONFIG_COLLECTION,
  featureFlagCatalog,
  parseFeatureReleaseConfig,
  resolveFeatureFlag,
  type ConfigScope,
  type ConfigValueType,
  type FeatureFlagKey,
  type FeatureFlagKind,
  type FeatureReleaseMode,
  type SystemConfigDocument,
  type UpsertConfigInput,
  ConfigNotFoundError,
  ConfigValidationError,
} from "./system-config.schema";

// ── Types ────────────────────────────────────────────────────────────

interface ConfigContext {
  headers: Headers;
  actorId: ObjectId;
}

export interface ResolvedFeatureFlag {
  key: FeatureFlagKey;
  label: string;
  kind: FeatureFlagKind;
  planDefault: boolean;
  platformMode: FeatureReleaseMode | null;
  /** Effective value when the org has no force on/off. */
  platformEnabled: boolean;
  override: boolean | null;
  effective: boolean;
}

// ── Service ──────────────────────────────────────────────────────────

export class SystemConfigService {
  private repo: SystemConfigRepository;
  private auditRepo: AuditLogRepository;

  constructor(private db: Db) {
    this.repo = new SystemConfigRepository(db);
    this.auditRepo = new AuditLogRepository(db);
  }

  /**
   * Resolves a config value with fallback: org → tier → global.
   * If scope/scopeId are provided, looks up that exact entry.
   * Otherwise resolves through the full chain for the given orgId.
   */
  async getConfig(
    key: string,
    scope?: ConfigScope,
    scopeId?: string,
  ): Promise<unknown | null> {
    if (scope) {
      const entry = await this.repo.findByKey(key, scope, scopeId);
      return entry?.value ?? null;
    }

    const allEntries = await this.repo.findAllByKey(key);
    if (allEntries.length === 0) return null;

    const orgEntry = allEntries.find((e) => e.scope === "org" && e.scopeId === scopeId);
    if (orgEntry) return orgEntry.value;

    const tierEntry = allEntries.find((e) => e.scope === "tier" && e.scopeId === scopeId);
    if (tierEntry) return tierEntry.value;

    const globalEntry = allEntries.find((e) => e.scope === "global");
    return globalEntry?.value ?? null;
  }

  /**
   * Resolves config for a specific org through the full fallback chain.
   */
  async getConfigForOrg(key: string, orgId: ObjectId): Promise<unknown | null> {
    const org = await this.db
      .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
      .findOne({ _id: orgId });

    if (!org) return null;

    const orgEntry = await this.repo.findByKey(key, "org", orgId.toString());
    if (orgEntry) return orgEntry.value;

    const tierEntry = await this.repo.findByKey(key, "tier", org.plan);
    if (tierEntry) return tierEntry.value;

    const globalEntry = await this.repo.findByKey(key, "global");
    return globalEntry?.value ?? null;
  }

  async setConfig(
    input: UpsertConfigInput,
    ctx: ConfigContext,
  ): Promise<unknown> {
    this.validateValue(input.value, input.valueType);

    const { before, after } = await this.repo.upsert(
      input.key,
      input.value,
      input.valueType,
      input.scope,
      ctx.actorId,
      input.scopeId,
      input.description,
    );

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "system.config_update",
        resourceType: "systemConfig",
        resourceId: input.key,
        before: before as unknown as Record<string, unknown> | null,
        after: after as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return after;
  }

  /**
   * Merged flags for one org.
   * Org force on/off wins. Otherwise a global release row (off, selected
   * tenants, or all tenants) applies. With no global row, release flags are
   * off and plan flags keep the current-plan default, then any tier row.
   * Legacy stored plan ids (team, platform) normalize before the default lookup.
   */
  async getFeatureFlagsForOrg(
    orgId: ObjectId,
  ): Promise<Record<FeatureFlagKey, boolean>> {
    const resolved = await this.resolveFeatureFlagsForOrg(orgId);
    return Object.fromEntries(resolved.map((flag) => [flag.key, flag.effective])) as Record<
      FeatureFlagKey,
      boolean
    >;
  }

  async resolveFeatureFlagsForOrg(orgId: ObjectId): Promise<ResolvedFeatureFlag[]> {
    const org = await this.db
      .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
      .findOne({ _id: orgId });

    if (!org) {
      throw new ConfigNotFoundError(`Organization ${orgId.toString()}`);
    }

    const storedPlan = typeof org.plan === "string" ? org.plan : "free";
    const plan = normalizeOrganizationPlan(storedPlan);
    const planDefaults = DEFAULT_FEATURE_FLAGS[plan];
    const orgIdString = orgId.toString();

    const scopeIds = storedPlan === plan ? [plan] : [plan, storedPlan];
    const tierOverrides: Partial<Record<FeatureFlagKey, boolean>> = {};
    for (const scopeId of scopeIds) {
      const tierRows = await this.repo.getFeatureFlags(scopeId);
      for (const entry of tierRows) {
        const key = entry.key as FeatureFlagKey;
        if (FEATURE_FLAG_KEYS.includes(key) && typeof entry.value === "boolean") {
          tierOverrides[key] = entry.value;
        }
      }
    }

    const orgRows = await this.db
      .collection<SystemConfigDocument>(SYSTEM_CONFIG_COLLECTION)
      .find({
        scope: "org",
        scopeId: orgIdString,
        key: { $in: [...FEATURE_FLAG_KEYS] },
      })
      .toArray();
    const orgOverrides: Partial<Record<FeatureFlagKey, boolean>> = {};
    for (const entry of orgRows) {
      const key = entry.key as FeatureFlagKey;
      if (FEATURE_FLAG_KEYS.includes(key) && typeof entry.value === "boolean") {
        orgOverrides[key] = entry.value;
      }
    }

    const globalRows = await this.db
      .collection<SystemConfigDocument>(SYSTEM_CONFIG_COLLECTION)
      .find({
        scope: "global",
        key: { $in: [...FEATURE_FLAG_KEYS] },
      })
      .toArray();
    const releases = new Map<FeatureFlagKey, ReturnType<typeof parseFeatureReleaseConfig>>();
    for (const entry of globalRows) {
      const key = entry.key as FeatureFlagKey;
      if (!FEATURE_FLAG_KEYS.includes(key)) continue;
      releases.set(key, parseFeatureReleaseConfig(entry.value));
    }

    return featureFlagCatalog().map((definition) => {
      const release = releases.get(definition.key) ?? null;
      const orgOverride = orgOverrides[definition.key];
      const planDefault = planDefaults[definition.key] === true;
      const platformEnabled = resolveFeatureFlag({
        key: definition.key,
        planDefault,
        tierOverride: tierOverrides[definition.key],
        release,
        orgId: orgIdString,
      });
      const effective = resolveFeatureFlag({
        key: definition.key,
        planDefault,
        tierOverride: tierOverrides[definition.key],
        release,
        orgOverride,
        orgId: orgIdString,
      });
      return {
        key: definition.key,
        label: definition.label,
        kind: definition.kind,
        planDefault,
        platformMode: release?.mode ?? null,
        platformEnabled,
        override: typeof orgOverride === "boolean" ? orgOverride : null,
        effective,
      };
    });
  }

  async isFeatureEnabled(
    orgId: ObjectId,
    featureKey: FeatureFlagKey,
  ): Promise<boolean> {
    const flags = await this.getFeatureFlagsForOrg(orgId);
    return flags[featureKey] ?? false;
  }

  async listAll(scope?: ConfigScope) {
    return this.repo.findAll(scope);
  }

  async getByKey(key: string, scope?: ConfigScope, scopeId?: string) {
    return this.repo.findByKey(key, scope, scopeId);
  }

  async deleteConfig(
    key: string,
    scope: ConfigScope,
    scopeId: string | undefined,
    ctx: ConfigContext,
  ): Promise<SystemConfigDocument | null> {
    const before = await this.repo.findByKey(key, scope, scopeId);
    if (!before) return null;

    const deleted = await this.repo.delete(key, scope, scopeId);
    if (!deleted) return null;

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "system.config_update",
        resourceType: "systemConfig",
        resourceId: key,
        before: before as unknown as Record<string, unknown>,
        after: null,
        headers: ctx.headers,
      }),
    );

    return deleted;
  }

  // ── Private helpers ──────────────────────────────────────────────

  private validateValue(value: unknown, valueType: ConfigValueType): void {
    switch (valueType) {
      case "string":
        if (typeof value !== "string") {
          throw new ConfigValidationError("Value must be a string");
        }
        break;
      case "number":
        if (typeof value !== "number" || Number.isNaN(value)) {
          throw new ConfigValidationError("Value must be a valid number");
        }
        break;
      case "boolean":
        if (typeof value !== "boolean") {
          throw new ConfigValidationError("Value must be a boolean");
        }
        break;
      case "json":
        if (value === null || typeof value !== "object") {
          throw new ConfigValidationError("Value must be a JSON object");
        }
        break;
      default:
        throw new ConfigValidationError(`Invalid valueType: ${valueType as string}`);
    }
  }
}
