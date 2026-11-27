import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";

const GLOBAL_COLLECTIONS = [
  "users",
  "accounts",
  "permissions",
  "roles",
  "rolePermissions",
  "systemConfig",
  "providers",
  "stagedModels",
  /** Platform-wide scenario catalog (templates for workspace journeys). */
  "evaluationScenarios",
] as const;

const TENANT_COLLECTIONS = [
  "organizations",
  "teams",
  "memberships",
  "invites",
  "projects",
  /** Workspaces (stored as presets with presetKind=workspace). */
  "presets",
  "modelCollections",
  "goldenDatasets",
  "evaluations",
  "evaluationResults",
  "billingAccounts",
  "creditUsageRecords",
  "compliancePolicies",
  "driftAlerts",
  "auditLogs",
  "apiKeys",
] as const;

async function ensureCollection(db: Db, name: string): Promise<void> {
  try {
    await db.createCollection(name);
    console.log(`  ✓ Created collection: ${name}`);
  } catch (err: unknown) {
    if (isMongoError(err) && err.codeName === "NamespaceExists") {
      console.log(`  – Collection already exists: ${name}`);
      return;
    }
    throw err;
  }
}

async function ensureIndex(
  db: Db,
  collection: string,
  spec: Record<string, 1 | -1 | "text">,
  options: {
    unique?: boolean;
    sparse?: boolean;
    expireAfterSeconds?: number;
    name?: string;
  } = {},
): Promise<void> {
  try {
    const indexName = await db.collection(collection).createIndex(spec, options);
    console.log(
      `  ✓ Created index ${indexName} on ${collection}`,
    );
  } catch (err: unknown) {
    if (
      isMongoError(err) &&
      (err.code === 85 || err.code === 86 || err.codeName === "IndexOptionsConflict")
    ) {
      const label = options.name ?? JSON.stringify(spec);
      console.log(
        `  – Index already exists on ${collection}: ${label}`,
      );
      return;
    }
    throw err;
  }
}

function isMongoError(
  err: unknown,
): err is { code?: number; codeName?: string; message: string } {
  return err instanceof Error && ("code" in err || "codeName" in err);
}

async function createCollections(db: Db): Promise<void> {
  console.log("[001] Creating global collections …");
  for (const name of GLOBAL_COLLECTIONS) {
    await ensureCollection(db, name);
  }

  console.log("[001] Creating tenant-scoped collections …");
  for (const name of TENANT_COLLECTIONS) {
    await ensureCollection(db, name);
  }
}

async function createIndexes(db: Db): Promise<void> {
  console.log("[001] Creating indexes …");

  // ── Global unique indexes ────────────────────────────────────────
  await ensureIndex(db, "users", { email: 1 }, { unique: true });
  await ensureIndex(db, "accounts", { userId: 1, providerId: 1 }, { unique: true });
  await ensureIndex(db, "permissions", { key: 1 }, { unique: true });
  await ensureIndex(db, "roles", { name: 1 }, { unique: true });

  // ── Global compound indexes ──────────────────────────────────────
  await ensureIndex(
    db,
    "rolePermissions",
    { roleId: 1, permissionId: 1 },
    { unique: true },
  );
  await ensureIndex(db, "systemConfig", { key: 1 });
  await ensureIndex(db, "providers", { slug: 1 }, { unique: true });
  await ensureIndex(db, "stagedModels", { providerId: 1, identifier: 1 });
  await ensureIndex(db, "evaluationScenarios", { id: 1 }, { unique: true });
  await ensureIndex(db, "evaluationScenarios", { category: 1 });
  await ensureIndex(
    db,
    "evaluationScenarios",
    { title: "text", description: "text", category: "text" },
    { name: "evaluationScenarios_text" },
  );

  // ── Tenant-scoped unique indexes ─────────────────────────────────
  await ensureIndex(db, "organizations", { slug: 1 }, { unique: true });
  await ensureIndex(db, "organizations", { ownerId: 1 });
  await ensureIndex(db, "invites", { token: 1 }, { unique: true });
  await ensureIndex(db, "apiKeys", { hashedKey: 1 }, { unique: true });

  // ── Tenant-scoped compound indexes ───────────────────────────────
  await ensureIndex(db, "teams", { organizationId: 1 });
  await ensureIndex(
    db,
    "memberships",
    { userId: 1, organizationId: 1, teamId: 1 },
    { unique: true },
  );
  await ensureIndex(db, "projects", { organizationId: 1, teamId: 1 });
  await ensureIndex(db, "presets", { organizationId: 1, teamId: 1 });
  await ensureIndex(db, "modelCollections", { organizationId: 1, teamId: 1 });
  await ensureIndex(
    db,
    "modelCollections",
    { shareToken: 1 },
    { unique: true, sparse: true, name: "modelCollections_shareToken" },
  );
  await ensureIndex(db, "goldenDatasets", { organizationId: 1, teamId: 1 });
  await ensureIndex(
    db,
    "evaluations",
    { organizationId: 1, teamId: 1, createdAt: -1 },
  );
  await ensureIndex(db, "evaluationResults", { evaluationId: 1 });
  await ensureIndex(db, "billingAccounts", { organizationId: 1 });
  await ensureIndex(
    db,
    "creditUsageRecords",
    { organizationId: 1, createdAt: -1 },
  );
  await ensureIndex(db, "compliancePolicies", { organizationId: 1 });
  await ensureIndex(db, "driftAlerts", { organizationId: 1, status: 1 });
  await ensureIndex(
    db,
    "auditLogs",
    { organizationId: 1, timestamp: -1 },
  );

  // ── TTL index ────────────────────────────────────────────────────
  await ensureIndex(
    db,
    "invites",
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: "invites_ttl_expiresAt" },
  );
}

export const migration001InitSchema: Migration = {
  name: "init-schema",
  version: 1,
  async up(db: Db): Promise<void> {
    await createCollections(db);
    await createIndexes(db);
  },
};
