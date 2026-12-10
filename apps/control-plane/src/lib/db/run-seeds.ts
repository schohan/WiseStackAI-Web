/**
 * CLI entry point — run with: npx tsx src/lib/db/run-seeds.ts
 *
 * Uses database config from db-config (which reads env via config.ts).
 */

import "../load-env.js";
import { MongoClient } from "mongodb";
import { getDatabaseConfig } from "../db-config.js";
import { seed001Rbac, type Seed } from "./seeds/001-rbac.js";
import { seed002Superadmin } from "./seeds/002-superadmin.js";
import { seed003SystemConfig } from "./seeds/003-system-config.js";
import { seed004BillingTiers } from "./seeds/004-billing-tiers.js";
import { seed006SuperadminDefaultOrg } from "./seeds/006-superadmin-default-org.js";
import { seed014BenchmarkScenarios } from "./seeds/014-benchmark-scenarios.js";
import { seed016RbacSync } from "./seeds/016-rbac-sync.js";
import { seed017ProjectUpdateMemberRoles } from "./seeds/017-preset-update-member-roles.js";
import { seed018UnifiedCreditsBilling } from "./seeds/018-unified-credits-billing.js";
import { seed019ModelScoringAndTrials } from "./seeds/019-model-scoring-and-trials.js";
import { seed020CurrentPlanFeatureFlags } from "./seeds/020-current-plan-feature-flags.js";
import { seed021GovernanceRbac } from "./seeds/021-governance-rbac.js";
import { seed022BackfillBillingAccounts } from "./seeds/022-backfill-billing-accounts.js";
import { seed023BenchmarkApproveRbac } from "./seeds/023-benchmark-approve-rbac.js";
import { seed024ProviderSourcePresets } from "./seeds/024-provider-source-presets.js";
import { seed025FeaturesOnByDefault } from "./seeds/025-features-on-by-default.js";

const SEEDS_COLLECTION = "_seeds";

const ALL_SEEDS: Seed[] = [
  seed001Rbac,
  seed002Superadmin,
  seed003SystemConfig,
  seed004BillingTiers,
  seed006SuperadminDefaultOrg,
  seed014BenchmarkScenarios,
  seed016RbacSync,
  seed017ProjectUpdateMemberRoles,
  seed018UnifiedCreditsBilling,
  seed019ModelScoringAndTrials,
  seed020CurrentPlanFeatureFlags,
  seed021GovernanceRbac,
  seed022BackfillBillingAccounts,
  seed023BenchmarkApproveRbac,
  seed024ProviderSourcePresets,
  seed025FeaturesOnByDefault,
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
      console.log("[run-seeds] All seeds already applied.");
    } else {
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
    }

    // Roles and permissions always follow rbac.schema.ts, so a new permission needs no new seed.
    console.log("[run-seeds] Syncing roles and permissions from rbac.schema.ts …");
    await seed016RbacSync.run(db);

    // Likewise the scenario catalog follows benchmark-scenario.catalog.ts (an idempotent upsert).
    console.log("[run-seeds] Syncing benchmark scenarios from benchmark-scenario.catalog.ts …");
    await seed014BenchmarkScenarios.run(db);
  } finally {
    await client.close();
    console.log("[run-seeds] Connection closed.");
  }
}

main().catch((err) => {
  console.error("[run-seeds] Fatal error:", err);
  process.exit(1);
});
