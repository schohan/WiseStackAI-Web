import type { Db } from "mongodb";
import { BENCHMARKS_COLLECTION } from "../../features/benchmarks/workflows/runs/benchmark.schema.js";
import type { Migration } from "../migration-runner.js";

/** The scheduler looks for scheduled benchmarks every few minutes; few benchmarks have a schedule. */
export const migration050BenchmarkSchedules: Migration = {
  name: "benchmark-schedules",
  version: 50,
  async up(db: Db): Promise<void> {
    await db.collection(BENCHMARKS_COLLECTION).createIndex(
      { organizationId: 1, "schedule.since": 1 },
      { name: "benchmarks_scheduled", partialFilterExpression: { "schedule.since": { $exists: true } } },
    );
  },
};
