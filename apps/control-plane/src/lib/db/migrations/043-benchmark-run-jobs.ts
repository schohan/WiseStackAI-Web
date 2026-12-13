import type { Db } from "mongodb";
import { BENCHMARK_UNIT_CHECKPOINTS_COLLECTION } from "../../features/benchmarks/workflows/runtime/unit-checkpoints.js";
import { JOB_QUEUE_COLLECTION } from "../../modules/job-queue/job-queue.schema.js";
import type { Migration } from "../migration-runner.js";

/** Benchmark runs in the job queue: finished units of a job, and a benchmark's latest job. */
export const migration043BenchmarkRunJobs: Migration = {
  name: "benchmark-run-jobs",
  version: 43,
  async up(db: Db): Promise<void> {
    const checkpoints = db.collection(BENCHMARK_UNIT_CHECKPOINTS_COLLECTION);
    await checkpoints.createIndex({ jobId: 1, unitKey: 1 }, { unique: true });
    // The job deletes its checkpoints when it ends; this catches any it could not.
    await checkpoints.createIndex({ updatedAt: 1 }, { expireAfterSeconds: 14 * 24 * 60 * 60 });
    // A benchmark's latest job, for runs whose job ended without recording them.
    await db
      .collection(JOB_QUEUE_COLLECTION)
      .createIndex({ type: 1, "payload.benchmarkId": 1, createdAt: -1 }, { partialFilterExpression: { type: "benchmark_run" } });
  },
};
