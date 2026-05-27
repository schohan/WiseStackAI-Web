/**
 * CLI entry point — run with: npx tsx src/lib/db/run-seeds.ts
 *
 * Uses database config from db-config (which reads env via config.ts).
 */

import "dotenv/config";
import { MongoClient } from "mongodb";
import { getDatabaseConfig } from "../db-config.js";
import { seed001Rbac, type Seed } from "./seeds/001-rbac.js";
import { seed002Superadmin } from "./seeds/002-superadmin.js";
import { seed003SystemConfig } from "./seeds/003-system-config.js";
import { seed004BillingTiers } from "./seeds/004-billing-tiers.js";
import { seed005ModelRegistry } from "./seeds/005-model-registry.js";
import { seed006SuperadminDefaultOrg } from "./seeds/006-superadmin-default-org.js";
import { seed007RbacPresetRead } from "./seeds/007-rbac-preset-read.js";
import { seed008RbacPresetCreate } from "./seeds/008-rbac-preset-create.js";
import { seed009RbacDatasetPermissions } from "./seeds/009-rbac-dataset-permissions.js";
import { seed010RbacEvaluationPermissions } from "./seeds/010-rbac-evaluation-permissions.js";
import { seed011RbacBillingViewOrgAdmin } from "./seeds/011-rbac-billing-view-org-admin.js";
import { seed012RbacTeamViewOrgAdmin } from "./seeds/012-rbac-team-view-org-admin.js";
import { seed013RbacTeamCreateOrgMember } from "./seeds/013-rbac-team-create-org-member.js";
import { seed014EvaluationScenarios } from "./seeds/014-evaluation-scenarios.js";
import { seed015RbacCollectionPermissions } from "./seeds/015-rbac-collection-permissions.js";

const SEEDS_COLLECTION = "_seeds";

const ALL_SEEDS: Seed[] = [
  seed001Rbac,
  seed002Superadmin,
  seed003SystemConfig,
  seed004BillingTiers,
  seed005ModelRegistry,
  seed006SuperadminDefaultOrg,
  seed007RbacPresetRead,
  seed008RbacPresetCreate,
  seed009RbacDatasetPermissions,
  seed010RbacEvaluationPermissions,
  seed011RbacBillingViewOrgAdmin,
  seed012RbacTeamViewOrgAdmin,
  seed013RbacTeamCreateOrgMember,
  seed014EvaluationScenarios,
  seed015RbacCollectionPermissions,
];

async function main(): Promise<void> {
  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";

  console.log(`[run-seeds] Connecting to ${dbName} …`);

  const client = new MongoClient(config.url);

  try {
    await client.connect();
    const db = client.db(dbName);

    const seedsCol = db.collection(SEEDS_COLLECTION);
    const applied = await seedsCol
      .find({}, { projection: { version: 1 } })
      .toArray();
    const appliedVersions = new Set(applied.map((r) => r.version));

    const sorted = [...ALL_SEEDS].sort((a, b) => a.version - b.version);
    const pending = sorted.filter((s) => !appliedVersions.has(s.version));

    if (pending.length === 0) {
      console.log("[run-seeds] All seeds already applied — nothing to do.");
      return;
    }

    console.log(`[run-seeds] ${pending.length} pending seed(s) to apply …`);

    for (const seed of pending) {
      console.log(`[run-seeds] Running ${seed.version} — ${seed.name}`);
      await seed.run(db);
      await seedsCol.insertOne({
        name: seed.name,
        version: seed.version,
        appliedAt: new Date(),
      });
      console.log(`[run-seeds] Completed ${seed.version}.`);
    }

    console.log("[run-seeds] All seeds applied successfully.");
  } finally {
    await client.close();
    console.log("[run-seeds] Connection closed.");
  }
}

main().catch((err) => {
  console.error("[run-seeds] Fatal error:", err);
  process.exit(1);
});
