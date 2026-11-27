/**
 * CLI script — delete all workspaces and evaluations (and related child data).
 *
 * Usage:
 *   pnpm db:clear-workspaces -- --confirm
 *
 * Deletes:
 *   - evaluationResults (all)
 *   - evaluations (all)
 *   - driftAlerts linked to workspaces
 *   - recommendationSets linked to workspaces
 *   - creditUsageRecords linked to evaluations
 *   - presets where presetKind is "workspace" or legacy scenarioId is set
 */

import "dotenv/config";
import { MongoClient, type ObjectId } from "mongodb";
import { getDatabaseConfig } from "../db-config.js";
import { CREDIT_USAGE_RECORDS_COLLECTION } from "../features/billing/workflows/accounts/billing.schema.js";
import { DRIFT_ALERTS_COLLECTION } from "../features/drift/workflows/watch/drift.schema.js";
import {
  EVALUATIONS_COLLECTION,
  EVALUATION_RESULTS_COLLECTION,
} from "../features/evaluations/workflows/runs/evaluation.schema.js";
import { PRESETS_COLLECTION } from "../modules/presets/preset.schema.js";
import { RECOMMENDATION_SETS_COLLECTION } from "../modules/recommendation-engine/recommendation.schema.js";

const WORKSPACE_PRESET_FILTER = {
  $or: [
    { presetKind: "workspace" },
    { scenarioId: { $exists: true, $type: "string", $ne: "" } },
  ],
};

async function countOrZero(
  col: ReturnType<MongoClient["db"]>["collection"],
  filter: Record<string, unknown> = {},
): Promise<number> {
  return col.countDocuments(filter);
}

async function main(): Promise<void> {
  if (!process.argv.includes("--confirm")) {
    console.error(
      "[clear-workspaces] Refusing to run without --confirm. This permanently deletes all workspaces and evaluations.",
    );
    process.exit(1);
  }

  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";

  console.log(`[clear-workspaces] Connecting to ${dbName} …`);

  const client = new MongoClient(config.url);

  try {
    await client.connect();
    const db = client.db(dbName);

    const presetsCol = db.collection(PRESETS_COLLECTION);
    const evaluationsCol = db.collection(EVALUATIONS_COLLECTION);
    const resultsCol = db.collection(EVALUATION_RESULTS_COLLECTION);
    const driftCol = db.collection(DRIFT_ALERTS_COLLECTION);
    const recommendationsCol = db.collection(RECOMMENDATION_SETS_COLLECTION);
    const creditsCol = db.collection(CREDIT_USAGE_RECORDS_COLLECTION);

    const workspacePresets = await presetsCol
      .find(WORKSPACE_PRESET_FILTER, { projection: { _id: 1 } })
      .toArray();
    const workspaceIds = workspacePresets.map((p) => p._id as ObjectId);

    const before = {
      workspaces: workspaceIds.length,
      evaluations: await countOrZero(evaluationsCol),
      evaluationResults: await countOrZero(resultsCol),
      driftAlerts: await countOrZero(
        driftCol,
        workspaceIds.length > 0 ? { presetId: { $in: workspaceIds } } : { presetId: { $exists: true } },
      ),
      recommendationSets: await countOrZero(
        recommendationsCol,
        workspaceIds.length > 0 ? { presetId: { $in: workspaceIds } } : {},
      ),
      creditUsageRecords: await countOrZero(creditsCol, {
        evaluationId: { $exists: true },
      }),
    };

    console.log("[clear-workspaces] Documents to delete:");
    console.log(`  workspaces:          ${before.workspaces}`);
    console.log(`  evaluations:         ${before.evaluations}`);
    console.log(`  evaluationResults:   ${before.evaluationResults}`);
    console.log(`  driftAlerts:         ${before.driftAlerts}`);
    console.log(`  recommendationSets:  ${before.recommendationSets}`);
    console.log(`  creditUsageRecords:  ${before.creditUsageRecords}`);

    const resultsDelete = await resultsCol.deleteMany({});
    const evaluationsDelete = await evaluationsCol.deleteMany({});
    const driftDelete = await driftCol.deleteMany(
      workspaceIds.length > 0
        ? { presetId: { $in: workspaceIds } }
        : { presetId: { $exists: true } },
    );
    const recommendationsDelete = await recommendationsCol.deleteMany(
      workspaceIds.length > 0 ? { presetId: { $in: workspaceIds } } : {},
    );
    const creditsDelete = await creditsCol.deleteMany({
      evaluationId: { $exists: true },
    });
    const presetsDelete = await presetsCol.deleteMany(WORKSPACE_PRESET_FILTER);

    console.log("[clear-workspaces] Deleted:");
    console.log(`  evaluationResults:   ${resultsDelete.deletedCount}`);
    console.log(`  evaluations:         ${evaluationsDelete.deletedCount}`);
    console.log(`  driftAlerts:         ${driftDelete.deletedCount}`);
    console.log(`  recommendationSets:  ${recommendationsDelete.deletedCount}`);
    console.log(`  creditUsageRecords:  ${creditsDelete.deletedCount}`);
    console.log(`  workspaces:          ${presetsDelete.deletedCount}`);
    console.log("[clear-workspaces] Done.");
  } finally {
    await client.close();
    console.log("[clear-workspaces] Connection closed.");
  }
}

main().catch((err) => {
  console.error("[clear-workspaces] Fatal error:", err);
  process.exit(1);
});
