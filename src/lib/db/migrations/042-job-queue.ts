import type { Db } from "mongodb";
import { JOB_QUEUE_COLLECTION } from "../../modules/job-queue/job-queue.schema.js";
import type { Migration } from "../migration-runner.js";

/** The background job queue shared by web and worker processes. */
export const migration042JobQueue: Migration = {
  name: "job-queue",
  version: 42,
  async up(db: Db): Promise<void> {
    const jobs = db.collection(JOB_QUEUE_COLLECTION);
    // Claim: queued and due, oldest first.
    await jobs.createIndex({ status: 1, type: 1, runAfter: 1 });
    // Expired leases: jobs whose worker died.
    await jobs.createIndex({ status: 1, leaseExpiresAt: 1 });
    // One active job per key (for example one per benchmark run).
    await jobs.createIndex(
      { activeKey: 1 },
      { unique: true, partialFilterExpression: { activeKey: { $exists: true } } },
    );
    // Finished jobs delete themselves after FINISHED_JOB_RETENTION_MS.
    await jobs.createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 });
  },
};
