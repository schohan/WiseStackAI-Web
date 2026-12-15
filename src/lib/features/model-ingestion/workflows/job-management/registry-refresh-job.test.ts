import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../../../../test/helpers/mongodb";
import { JobQueueRepository } from "../../../../modules/job-queue/job-queue.repository";
import { JOB_QUEUE_COLLECTION, type JobDocument } from "../../../../modules/job-queue/job-queue.schema";
import { RegistryRefreshJobRepository } from "./registry-refresh-job.repository";
import { registryRefreshJobHandler } from "./registry-refresh-job";
import {
  REGISTRY_REFRESH_ACTIVE_KEY,
  REGISTRY_REFRESH_JOB,
  type RegistryRefreshJobPayload,
} from "./registry-refresh-job.schema";
import { RegistryRefreshJobConflictError } from "./registry-refresh.schema";
import { RegistryRefreshService } from "./registry-refresh.service";

let db: Db;
const ctx = { headers: new Headers(), actorId: new ObjectId() };

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

/** A refresh job as `triggerJob` stores it, plus its queue job. */
async function queuedRefresh(): Promise<{ refreshId: ObjectId; queueJob: JobDocument<RegistryRefreshJobPayload> }> {
  const refresh = await new RegistryRefreshJobRepository(db).insertQueued({
    createdBy: ctx.actorId,
    sources: ["openrouter"],
    trigger: "manual",
  });
  const queueJob = await new JobQueueRepository(db).enqueue<RegistryRefreshJobPayload>({
    type: REGISTRY_REFRESH_JOB,
    payload: { refreshJobId: refresh._id.toString() },
    activeKey: REGISTRY_REFRESH_ACTIVE_KEY,
    maxAttempts: 1,
  });
  return { refreshId: refresh._id, queueJob };
}

describe("registry refresh through the job queue", () => {
  it("cancels a queued refresh at once, in the queue and on the refresh job", async () => {
    const { refreshId, queueJob } = await queuedRefresh();

    const result = await new RegistryRefreshService(db).cancelJob(refreshId.toString(), ctx);

    expect(result).toEqual({ cancelled: true });
    expect((await new RegistryRefreshJobRepository(db).findById(refreshId))?.status).toBe("cancelled");
    expect((await new JobQueueRepository(db).get(queueJob._id))?.status).toBe("cancelled");
  });

  it("flags a running refresh for its worker, wherever that worker runs", async () => {
    const { refreshId, queueJob } = await queuedRefresh();
    const queue = new JobQueueRepository(db);
    await queue.claim("other-host:1", [REGISTRY_REFRESH_JOB], 60_000);
    await new RegistryRefreshJobRepository(db).markRunning(refreshId, "refreshing");

    await new RegistryRefreshService(db).cancelJob(refreshId.toString(), ctx);

    // The worker sees the flag, aborts, and its end hook records the cancel.
    expect((await queue.get(queueJob._id))?.cancelRequested).toBe(true);
    expect((await new RegistryRefreshJobRepository(db).findById(refreshId))?.status).toBe("running");
    await registryRefreshJobHandler(db).onEnd!(queueJob, "cancelled");
    expect((await new RegistryRefreshJobRepository(db).findById(refreshId))?.status).toBe("cancelled");
  });

  it("closes a refresh that has no queue job, so it can't stay running forever", async () => {
    const refresh = await new RegistryRefreshJobRepository(db).insertQueued({
      createdBy: ctx.actorId,
      sources: ["openrouter"],
      trigger: "manual",
    });

    await new RegistryRefreshService(db).cancelJob(refresh._id.toString(), ctx);

    expect((await new RegistryRefreshJobRepository(db).findById(refresh._id))?.status).toBe("cancelled");
  });

  it("records a worker failure on the refresh job", async () => {
    const { refreshId, queueJob } = await queuedRefresh();

    await registryRefreshJobHandler(db).onEnd!(queueJob, "failed", "worker died");

    const refresh = await new RegistryRefreshJobRepository(db).findById(refreshId);
    expect(refresh?.status).toBe("failed");
    expect(refresh?.errorMessage).toBe("worker died");
  });

  it("rethrows an abort so the queue can hand the job to another worker on shutdown", async () => {
    const { refreshId, queueJob } = await queuedRefresh();
    const controller = new AbortController();
    controller.abort("shutdown");

    await expect(
      registryRefreshJobHandler(db).run({ job: queueJob, payload: queueJob.payload, signal: controller.signal }),
    ).rejects.toBeDefined();
    // Not marked cancelled or failed: the next worker runs it again.
    expect((await new RegistryRefreshJobRepository(db).findById(refreshId))?.status).not.toMatch(/cancelled|failed/);
  });

  it("refuses a second refresh while one is queued", async () => {
    await queuedRefresh();
    await expect(
      new RegistryRefreshService(db).triggerJob({ sources: ["openrouter"] }, ctx),
    ).rejects.toBeInstanceOf(RegistryRefreshJobConflictError);
    expect(await db.collection(JOB_QUEUE_COLLECTION).countDocuments({ type: REGISTRY_REFRESH_JOB })).toBe(1);
  });
});
