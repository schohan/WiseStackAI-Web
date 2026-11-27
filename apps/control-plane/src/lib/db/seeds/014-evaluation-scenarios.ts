import type { Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import { EVALUATION_SCENARIO_SEEDS } from "../../modules/evaluation-scenarios/evaluation-scenario.catalog.js";
import { EVALUATION_SCENARIOS_COLLECTION } from "../../modules/evaluation-scenarios/evaluation-scenario.schema.js";

/**
 * Seeds the platform-wide evaluation scenario catalog. Scenarios are reusable
 * templates (e.g. Content Moderation, Document Q&A) — not user workspaces.
 * Workspaces are tenant-scoped preset documents with presetKind=workspace.
 */
export const seed014EvaluationScenarios: Seed = {
  name: "evaluation-scenarios-catalog",
  version: 14,
  async run(db: Db): Promise<void> {
    const col = db.collection(EVALUATION_SCENARIOS_COLLECTION);
    const now = new Date();

    for (const scenario of EVALUATION_SCENARIO_SEEDS) {
      await col.updateOne(
        { id: scenario.id },
        {
          $set: {
            ...scenario,
            updatedAt: now,
          },
          $setOnInsert: {
            createdAt: now,
          },
        },
        { upsert: true },
      );
      console.log(`  ✓ Upserted evaluation scenario: ${scenario.id}`);
    }
  },
};
