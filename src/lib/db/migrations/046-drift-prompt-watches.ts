import type { Db } from "mongodb";
import { DRIFT_ALERTS_COLLECTION } from "../../features/drift/workflows/watch/drift.schema.js";
import { DRIFT_PROMPT_WATCHES_COLLECTION } from "../../features/drift/workflows/prompt-check/prompt-watch.schema.js";
import type { Migration } from "../migration-runner.js";

/**
 * Drift watches on a comparison's model choice.
 * - Every alert stored so far watched a benchmark: it gets `source: "benchmark"`.
 * - `driftPromptWatches` gets one watch per comparison, and lookups by project and for the scheduler.
 */
export const migration046DriftPromptWatches: Migration = {
  name: "drift-prompt-watches",
  version: 46,
  async up(db: Db): Promise<void> {
    await db.collection(DRIFT_ALERTS_COLLECTION).updateMany(
      { source: { $exists: false } },
      { $set: { source: "benchmark" } },
    );
    const watches = db.collection(DRIFT_PROMPT_WATCHES_COLLECTION);
    await watches.createIndex({ organizationId: 1, quickCompareId: 1 }, { unique: true });
    await watches.createIndex({ organizationId: 1, projectId: 1 });
    await watches.createIndex({ organizationId: 1, enabled: 1 });
  },
};
