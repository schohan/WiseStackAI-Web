import { type Db, ObjectId } from "mongodb";
import {
  ORGANIZATIONS_COLLECTION,
  type OrganizationDocument,
} from "../organization/organization.schema";
import { SystemConfigService } from "../system-config/system-config.service";
import {
  featureFlagCatalog,
  isReleaseFeatureFlag,
  parseFeatureReleaseConfig,
  SYSTEM_CONFIG_COLLECTION,
  type FeatureFlagDefinition,
  type FeatureFlagKey,
  type FeatureReleaseMode,
  type SystemConfigDocument,
  ConfigValidationError,
} from "../system-config/system-config.schema";

export type FeatureReleaseEditorMode = FeatureReleaseMode | "inherit";

export interface FeatureReleaseTenant {
  id: string;
  name: string;
  slug: string;
}

export interface FeatureReleaseView extends FeatureFlagDefinition {
  /** `inherit` means no global row: plan flags use the subscription, release flags are off. */
  mode: FeatureReleaseEditorMode;
  tenantIds: string[];
  tenants: FeatureReleaseTenant[];
}

interface ReleaseContext {
  headers: Headers;
  actorId: ObjectId;
}

const MAX_SELECTED_TENANTS = 200;

export async function listFeatureReleases(db: Db): Promise<FeatureReleaseView[]> {
  const catalog = featureFlagCatalog();
  const keys = catalog.map((entry) => entry.key);
  const rows = await db
    .collection<SystemConfigDocument>(SYSTEM_CONFIG_COLLECTION)
    .find({ scope: "global", key: { $in: keys } })
    .toArray();
  const byKey = new Map(rows.map((row) => [row.key, row]));

  const selectedIds = new Set<string>();
  const parsed = new Map<FeatureFlagKey, ReturnType<typeof parseFeatureReleaseConfig>>();
  for (const entry of catalog) {
    const config = parseFeatureReleaseConfig(byKey.get(entry.key)?.value);
    parsed.set(entry.key, config);
    for (const id of config?.tenantIds ?? []) selectedIds.add(id);
  }

  const tenantsById = await loadTenants(db, [...selectedIds]);

  return catalog.map((entry) => {
    const config = parsed.get(entry.key) ?? null;
    const tenantIds = config?.tenantIds ?? [];
    return {
      ...entry,
      mode: config?.mode ?? (entry.kind === "release" ? "off" : "inherit"),
      tenantIds,
      tenants: tenantIds.map(
        (id) => tenantsById.get(id) ?? { id, name: "Unknown tenant", slug: id },
      ),
    };
  });
}

export async function updateFeatureRelease(
  db: Db,
  input: { key: string; mode: string; tenantIds?: unknown },
  ctx: ReleaseContext,
): Promise<FeatureReleaseView> {
  const definition = featureFlagCatalog().find((entry) => entry.key === input.key);
  if (!definition) {
    throw new ConfigValidationError(`Unknown feature flag: ${input.key}`);
  }

  const mode = input.mode;
  if (mode !== "off" && mode !== "selected" && mode !== "all" && mode !== "inherit") {
    throw new ConfigValidationError("mode must be off, selected, all, or inherit");
  }
  if (mode === "inherit" && isReleaseFeatureFlag(definition.key)) {
    throw new ConfigValidationError("Release features do not inherit a plan");
  }

  const tenantIds = normalizeTenantIds(input.tenantIds ?? []);
  await assertTenantsExist(db, tenantIds);

  const config = new SystemConfigService(db);
  if (mode === "inherit") {
    await config.deleteConfig(definition.key, "global", undefined, ctx);
  } else {
    await config.setConfig(
      {
        key: definition.key,
        value: { mode, tenantIds },
        valueType: "json",
        scope: "global",
        description: `Feature release for ${definition.label}`,
      },
      ctx,
    );
  }

  // A selected list means those tenants have the feature. Drop an older
  // force-off so it cannot hide a tenant the superadmin just allowed.
  if (mode === "selected") {
    for (const tenantId of tenantIds) {
      const existing = await config.getByKey(definition.key, "org", tenantId);
      if (existing?.value === false) {
        await config.deleteConfig(definition.key, "org", tenantId, ctx);
      }
    }
  }

  const listed = await listFeatureReleases(db);
  const updated = listed.find((entry) => entry.key === definition.key);
  if (!updated) {
    throw new ConfigValidationError(`Feature flag was not saved: ${definition.key}`);
  }
  return updated;
}

function normalizeTenantIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    throw new ConfigValidationError("tenantIds must be a list of organization ids");
  }
  if (raw.length > MAX_SELECTED_TENANTS) {
    throw new ConfigValidationError(
      `Select at most ${MAX_SELECTED_TENANTS} tenants`,
    );
  }
  const ids: string[] = [];
  for (const id of raw) {
    if (typeof id !== "string" || !ObjectId.isValid(id)) {
      throw new ConfigValidationError("tenantIds must be organization ids");
    }
    const normalized = new ObjectId(id).toString();
    if (!ids.includes(normalized)) ids.push(normalized);
  }
  return ids;
}

async function assertTenantsExist(db: Db, tenantIds: string[]): Promise<void> {
  if (tenantIds.length === 0) return;
  const found = await db
    .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
    .countDocuments({ _id: { $in: tenantIds.map((id) => new ObjectId(id)) } });
  if (found !== tenantIds.length) {
    throw new ConfigValidationError("One or more tenants were not found");
  }
}

async function loadTenants(
  db: Db,
  ids: string[],
): Promise<Map<string, FeatureReleaseTenant>> {
  if (ids.length === 0) return new Map();
  const orgs = await db
    .collection<OrganizationDocument>(ORGANIZATIONS_COLLECTION)
    .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } })
    .project({ name: 1, slug: 1 })
    .toArray();
  return new Map(
    orgs.map((org) => [
      org._id.toString(),
      {
        id: org._id.toString(),
        name: typeof org.name === "string" ? org.name : "Tenant",
        slug: typeof org.slug === "string" ? org.slug : "",
      },
    ]),
  );
}
