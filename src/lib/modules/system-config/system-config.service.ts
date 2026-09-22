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
  type ConfigScope,
  type ConfigValueType,
  type FeatureFlagKey,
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
   * Returns the merged feature flags for an org:
   * current-plan defaults, then tier systemConfig, then org systemConfig.
   * Legacy stored plan ids (team, platform) normalize before the default lookup.
   */
  async getFeatureFlagsForOrg(
    orgId: ObjectId,
  ): Promise<Record<FeatureFlagKey, boolean>> {
    const org = await this.db
      .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
      .findOne({ _id: orgId });

    if (!org) {
      throw new ConfigNotFoundError(`Organization ${orgId.toString()}`);
    }

    const storedPlan = typeof org.plan === "string" ? org.plan : "free";
    const plan = normalizeOrganizationPlan(storedPlan);
    const tierFlags: Record<FeatureFlagKey, boolean> = {
      ...DEFAULT_FEATURE_FLAGS[plan],
    };

    const scopeIds = storedPlan === plan ? [plan] : [plan, storedPlan];
    for (const scopeId of scopeIds) {
      const tierOverrides = await this.repo.getFeatureFlags(scopeId);
      for (const entry of tierOverrides) {
        const key = entry.key as FeatureFlagKey;
        if (FEATURE_FLAG_KEYS.includes(key)) {
          tierFlags[key] = entry.value as boolean;
        }
      }
    }

    const orgOverrides = await this.db
      .collection("systemConfig")
      .find({
        scope: "org",
        scopeId: orgId.toString(),
        key: { $regex: /^enable/ },
      })
      .toArray();

    for (const entry of orgOverrides) {
      const key = entry.key as FeatureFlagKey;
      if (FEATURE_FLAG_KEYS.includes(key)) {
        tierFlags[key] = entry.value as boolean;
      }
    }

    return tierFlags;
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
