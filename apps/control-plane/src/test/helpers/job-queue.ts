import type { Db } from "mongodb";
import pino from "pino";
import { createJobHandlers } from "../../lib/modules/job-queue/job-handlers";
import { JobQueueRepository } from "../../lib/modules/job-queue/job-queue.repository";
import { JOB_QUEUE_COLLECTION } from "../../lib/modules/job-queue/job-queue.schema";
import { JobWorker } from "../../lib/modules/job-queue/job-worker";

/**
 * Runs every queued job with the real handlers and a real worker, then stops it. Lets a test
 * create a run and read its result without a separate worker process.
 */
export async function runQueuedJobs(db: Db, timeoutMs = 10_000): Promise<void> {
  const worker = new JobWorker(
    new JobQueueRepository(db),
    createJobHandlers(db),
    { concurrency: 4, leaseMs: 60_000, pollMs: 10, cancelCheckMs: 10, drainMs: 5_000 },
    pino({ level: "silent" }),
  );
  worker.start();
  const deadline = Date.now() + timeoutMs;
  try {
    while ((await db.collection(JOB_QUEUE_COLLECTION).countDocuments({ status: { $in: ["queued", "running"] } })) > 0) {
      if (Date.now() > deadline) throw new Error("Queued jobs did not finish in time");
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  } finally {
    await worker.stop();
  }
}
