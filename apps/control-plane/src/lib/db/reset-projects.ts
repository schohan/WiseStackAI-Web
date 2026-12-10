/**
 * CLI script — delete every project and everything that belongs to one.
 *
 * Use on a dev database after the workspace → project change (no migration is provided).
 *
 * Usage:
 *   pnpm db:reset-projects -- --confirm
 *   pnpm db:seed
 *
 * Deletes all documents in:
 *   - projects, and the legacy presets collection
 *   - benchmarks, benchmark results, traces and artifacts, decision comments, recommendation sets
 *   - Quick Compares and quick prompts
 *   - datasets, dataset versions, synthesis jobs and their source documents
 *   - prompt templates
 *   - drift alerts, drift configs and drift watch snapshots
 *   - example showcases
 * Also deletes workload profiles tied to a project, and credit spend rows tied to a project,
 * benchmark or run. Organizations, teams, members, billing balances and the model catalog stay.
 */

import "../load-env.js";
import { MongoClient } from "mongodb";
import { getDatabaseConfig } from "../db-config.js";
import { CREDIT_USAGE_RECORDS_COLLECTION } from "../features/billing/workflows/accounts/billing.schema.js";
import {
  DRIFT_ALERTS_COLLECTION,
  DRIFT_CONFIGS_COLLECTION,
  DRIFT_WATCH_SNAPSHOTS_COLLECTION,
} from "../features/drift/workflows/watch/drift.schema.js";
import {
  BENCHMARKS_COLLECTION,
  BENCHMARK_ARTIFACTS_COLLECTION,
  BENCHMARK_RESULTS_COLLECTION,
  BENCHMARK_TRACES_COLLECTION,
} from "../features/benchmarks/workflows/runs/benchmark.schema.js";
import { DECISION_COMMENTS_COLLECTION } from "../features/benchmarks/workflows/runs/decision-comments.js";
import { EXAMPLE_SHOWCASES_COLLECTION } from "../features/examples/example-showcase.schema.js";
import { WORKLOAD_PROFILES_COLLECTION } from "../features/finops/workflows/portfolio/cost-projection.schema.js";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
} from "../features/golden-datasets/workflows/datasets/golden-dataset.schema.js";
import {
  DATASET_SOURCE_DOCUMENTS_COLLECTION,
  GOLDEN_SYNTHESIS_JOBS_COLLECTION,
} from "../features/golden-synthesis/workflows/synthesis/golden-synthesis.schema.js";
import { QUICK_COMPARES_COLLECTION } from "../features/quick-compare/workflows/quick-compare/quick-compare.schema.js";
import { PROJECTS_COLLECTION } from "../modules/projects/project.schema.js";
import { PROMPT_TEMPLATES_COLLECTION } from "../modules/prompts/prompt.schema.js";
import { ensurePromptTemplateIndexes } from "../modules/prompts/prompt.repository.js";
import { QUICK_PROMPTS_COLLECTION } from "../modules/quick-prompt/quick-prompt.schema.js";
import { RECOMMENDATION_SETS_COLLECTION } from "../modules/recommendation-engine/recommendation.schema.js";

/** Pre-rename collection that held workspaces. */
const LEGACY_PRESETS_COLLECTION = "presets";

const CLEAR_ALL = [
  PROJECTS_COLLECTION,
  LEGACY_PRESETS_COLLECTION,
  BENCHMARKS_COLLECTION,
  BENCHMARK_RESULTS_COLLECTION,
  BENCHMARK_TRACES_COLLECTION,
  BENCHMARK_ARTIFACTS_COLLECTION,
  DECISION_COMMENTS_COLLECTION,
  RECOMMENDATION_SETS_COLLECTION,
  QUICK_COMPARES_COLLECTION,
  QUICK_PROMPTS_COLLECTION,
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
  GOLDEN_SYNTHESIS_JOBS_COLLECTION,
  DATASET_SOURCE_DOCUMENTS_COLLECTION,
  PROMPT_TEMPLATES_COLLECTION,
  DRIFT_ALERTS_COLLECTION,
  DRIFT_CONFIGS_COLLECTION,
  DRIFT_WATCH_SNAPSHOTS_COLLECTION,
  EXAMPLE_SHOWCASES_COLLECTION,
];

const PROJECT_LINKED = { $or: [{ projectId: { $exists: true } }, { workspaceId: { $exists: true } }] };

const CLEAR_MATCHING: { collection: string; filter: Record<string, unknown> }[] = [
  { collection: WORKLOAD_PROFILES_COLLECTION, filter: PROJECT_LINKED },
  {
    collection: CREDIT_USAGE_RECORDS_COLLECTION,
    filter: {
      $or: [
        ...PROJECT_LINKED.$or,
        { benchmarkId: { $exists: true } },
        { activityId: { $exists: true } },
      ],
    },
  },
];

async function main(): Promise<void> {
  if (!process.argv.includes("--confirm")) {
    console.error(
      "[reset-projects] Refusing to run without --confirm. This permanently deletes every project and its data.",
    );
    process.exit(1);
  }

  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";
  console.log(`[reset-projects] Connecting to ${dbName} …`);
  const client = new MongoClient(config.url);

  try {
    await client.connect();
    const db = client.db(dbName);

    for (const name of CLEAR_ALL) {
      const { deletedCount } = await db.collection(name).deleteMany({});
      console.log(`  ${name.padEnd(28)} ${deletedCount}`);
    }
    for (const { collection, filter } of CLEAR_MATCHING) {
      const { deletedCount } = await db.collection(collection).deleteMany(filter);
      console.log(`  ${collection.padEnd(28)} ${deletedCount} (project-linked only)`);
    }
    // Prompts are now unique per project; swap the old per-visibility name indexes.
    await ensurePromptTemplateIndexes(db);
    console.log("[reset-projects] Done. Run `pnpm db:seed` to restore seeded data.");
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("[reset-projects] Fatal error:", err);
  process.exit(1);
});
