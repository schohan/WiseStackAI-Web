import type { Db } from "mongodb";
import { DECISION_COMMENTS_COLLECTION } from "../../features/benchmarks/workflows/runs/decision-comments.js";
import type { Migration } from "../migration-runner.js";

/** Comments on a decision are read together, oldest first. */
export const migration038DecisionComments: Migration = {
  name: "decision-comments",
  version: 38,
  async up(db: Db): Promise<void> {
    await db.collection(DECISION_COMMENTS_COLLECTION).createIndex({ organizationId: 1, benchmarkId: 1, createdAt: 1 });
  },
};
