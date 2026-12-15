import { ObjectId, type Db } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb";
import { JobQueueRepository } from "../../../lib/modules/job-queue/job-queue.repository";
import { JOB_QUEUE_COLLECTION } from "../../../lib/modules/job-queue/job-queue.schema";
import { getOpsOverview, listQueueJobsForAdmin } from "../../../lib/modules/admin/ops.service";

let db: Db;
let queue: JobQueueRepository;

beforeAll(async () => {
  db = await setupTestDb();
});
afterAll(teardownTestDb);
beforeEach(async () => {
  await clearTestDb();
  queue = new JobQueueRepository(db);
});

describe("ops job queue view", () => {
  it("reports worker health from the queue", async () => {
    const old = await queue.enqueue({ type: "benchmark_run", payload: { benchmarkId: "b1" } });
    await queue.enqueue({ type: "quick_compare", payload: { trialId: "t1" } });
    const running = await queue.enqueue({ type: "golden_synthesis", payload: { synthesisJobId: "s1" } });
    const failed = await queue.enqueue({ type: "quick_prompt", payload: {} });
    const jobs = db.collection(JOB_QUEUE_COLLECTION);
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    await jobs.updateOne({ _id: old._id }, { $set: { createdAt: tenMinutesAgo } });
    // A running job whose worker stopped: its lease has run out.
    await jobs.updateOne(
      { _id: running._id },
      { $set: { status: "running", leaseOwner: "w1", leaseExpiresAt: new Date(Date.now() - 1000), attempts: 1 } },
    );
    await jobs.updateOne({ _id: failed._id }, { $set: { status: "failed", finishedAt: new Date(), lastError: "boom" }, $unset: { activeKey: "" } });

    const { worker } = await getOpsOverview(db);
    expect(worker).toEqual({
      queued: 2,
      running: 1,
      oldestQueuedAt: tenMinutesAgo.toISOString(),
      expiredLeases: 1,
      failedLastDay: 1,
      byType: {
        benchmark_run: { queued: 1, running: 0 },
        quick_compare: { queued: 1, running: 0 },
        golden_synthesis: { queued: 0, running: 1 },
      },
    });
  });

  it("lists jobs newest first with a link to the run each one runs", async () => {
    await queue.enqueue({ type: "benchmark_run", payload: { benchmarkId: "b1" } });
    await queue.enqueue({ type: "quick_prompt", payload: { runId: "r1" } });
    const synthesis = await queue.enqueue({ type: "golden_synthesis", payload: { synthesisJobId: "s1" } });
    await db.collection(JOB_QUEUE_COLLECTION).updateOne(
      { _id: synthesis._id },
      { $set: { createdAt: new Date(Date.now() + 1000) } },
    );

    const all = await listQueueJobsForAdmin(db, { limit: 10, offset: 0 });
    expect(all.total).toBe(3);
    expect(all.jobs.map((job) => [job.type, job.target])).toEqual([
      ["golden_synthesis", { kind: "synthesis", id: "s1" }],
      ["quick_prompt", null],
      ["benchmark_run", { kind: "eval", id: "b1" }],
    ]);

    const filtered = await listQueueJobsForAdmin(db, { limit: 10, offset: 0, type: "benchmark_run", status: "queued" });
    expect(filtered.jobs).toHaveLength(1);
    expect(filtered.jobs[0]).toMatchObject({ status: "queued", attempts: 0, leaseOwner: null, lastError: null });
    expect(ObjectId.isValid(filtered.jobs[0]!.jobId)).toBe(true);
  });
});
