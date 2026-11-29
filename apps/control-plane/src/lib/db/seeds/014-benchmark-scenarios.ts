import type { Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import { BENCHMARK_SCENARIO_SEEDS } from "../../modules/benchmark-scenarios/benchmark-scenario.catalog.js";
import { BENCHMARK_SCENARIOS_COLLECTION } from "../../modules/benchmark-scenarios/benchmark-scenario.schema.js";

/**
 * Seeds the platform-wide benchmark scenario catalog. Scenarios are reusable
 * templates (e.g. Content Moderation, Document Q&A) — not user workspaces.
 * Workspaces are tenant-scoped preset documents with presetKind=workspace.
 */
export const seed014BenchmarkScenarios: Seed = {
  name: "benchmark-scenarios-catalog",
  version: 14,
  async run(db: Db): Promise<void> {
    const col = db.collection(BENCHMARK_SCENARIOS_COLLECTION);
    const now = new Date();

    for (const scenario of BENCHMARK_SCENARIO_SEEDS) {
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
      console.log(`  ✓ Upserted benchmark scenario: ${scenario.id}`);
    }
  },
};
