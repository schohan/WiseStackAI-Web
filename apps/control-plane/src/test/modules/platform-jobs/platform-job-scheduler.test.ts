import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { runDuePlatformJobs } from "../../../lib/modules/platform-jobs/platform-job-scheduler.js";
import { PLATFORM_JOBS_COLLECTION } from "../../../lib/modules/platform-jobs/platform-job.schema.js";
import { REGISTRY_REFRESH_JOBS_COLLECTION } from "../../../lib/features/model-ingestion/workflows/job-management/registry-refresh.schema.js";

const now = new Date("2026-06-01T12:00:00.000Z");

async function insertJob(enabled = true, nextRunAt = new Date("2026-01-01T00:00:00.000Z")) {
  const db = getTestDb();
  const createdBy = new ObjectId();
  const result = await db.collection(PLATFORM_JOBS_COLLECTION).insertOne({
    name: "Nightly refresh",
    type: "registry_refresh",
    enabled,
    schedule: { cadence: "daily", minuteUtc: 0, hourUtc: 2, weekdayUtc: 0 },
    config: { providerConnectionIds: [new ObjectId()] },
    nextRunAt,
    createdBy,
    createdAt: now,
    updatedAt: now,
  });
  return result.insertedId;
}

describe("runDuePlatformJobs", () => {
  beforeAll(setupTestDb);
  afterAll(teardownTestDb);
  beforeEach(clearTestDb);

  it("runs a due job and advances the next slot", async () => {
    const db = getTestDb();
    const id = await insertJob();
    const seen: string[] = [];
    const result = await runDuePlatformJobs(db, now, {
      trigger: async (_db, job) => {
        seen.push(job._id.toString());
        return "ran";
      },
    });
    expect(result.ran).toEqual([id.toString()]);
    expect(seen).toEqual([id.toString()]);
    const saved = await db.collection(PLATFORM_JOBS_COLLECTION).findOne({ _id: id });
    expect(saved?.lastScheduledAt?.toISOString()).toBe(now.toISOString());
    expect(saved?.nextRunAt?.toISOString()).toBe("2026-06-02T02:00:00.000Z");
    expect(saved?.schedulerLeaseId).toBeUndefined();
  });

  it("skips the slot when a registry refresh is already running", async () => {
    const db = getTestDb();
    const id = await insertJob();
    await db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).insertOne({
      status: "running",
      trigger: "manual",
      sources: ["openrouter"],
      progress: 0.2,
      stats: {
        providersCreated: 0,
        providersUpdated: 0,
        modelsCreated: 0,
        modelsUpdated: 0,
        modelsSkipped: 0,
        totalFetched: 0,
        endpointsFetched: 0,
        endpointsErrors: 0,
        artificialAnalysisMatched: 0,
        errors: [],
      },
      createdBy: new ObjectId(),
      createdAt: now,
    });
    const result = await runDuePlatformJobs(db, now);
    expect(result.skipped).toEqual([id.toString()]);
    expect(result.ran).toEqual([]);
    const saved = await db.collection(PLATFORM_JOBS_COLLECTION).findOne({ _id: id });
    expect(saved?.lastScheduledAt).toBeUndefined();
    expect(saved?.nextRunAt?.toISOString()).toBe("2026-06-02T02:00:00.000Z");
  });

  it("ignores disabled jobs and jobs that are not due", async () => {
    const db = getTestDb();
    await insertJob(false);
    await insertJob(true, new Date("2026-12-01T00:00:00.000Z"));
    const result = await runDuePlatformJobs(db, now, {
      trigger: async () => {
        throw new Error("should not run");
      },
    });
    expect(result).toEqual({ ran: [], skipped: [], failed: [] });
  });
});
