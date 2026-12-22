import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../../test/helpers/mongodb";

// The tasks have their own tests; here they only record that they ran.
const ran = vi.hoisted(() => ({ count: 0, hold: false, release: null as null | (() => void) }));
const task = vi.hoisted(() => async () => {
  ran.count += 1;
  return {};
});
vi.mock("../../features/drift/workflows/watch/drift-scheduler", () => ({
  // The first task can be held open, to make two runs overlap.
  runDueDriftScans: async () => {
    if (!ran.hold) return task();
    await new Promise<void>((resolve) => (ran.release = resolve));
    return task();
  },
}));
vi.mock("../../features/drift/workflows/prompt-check/prompt-check-scheduler", () => ({ runDuePromptChecks: task }));
vi.mock("../../features/benchmarks/workflows/runs/benchmark-scheduler", () => ({ runDueBenchmarks: task }));
vi.mock("../webhook/webhook.service", () => ({ runDueWebhookDeliveries: task }));
vi.mock("../platform-jobs/platform-job-scheduler", () => ({ runDuePlatformJobs: task }));
vi.mock("../../features/operations/reconcile-stale-jobs", () => ({ reconcileStaleExecutionJobs: task }));
vi.mock("../../features/golden-datasets/workflows/case-files/case-files", () => ({ purgeExpiredCaseFiles: task }));
vi.mock("../audit/audit-retention", () => ({ purgeExpiredAuditLogs: task }));
vi.mock("../../features/examples/example-showcase.service", () => ({ autoFillExamples: task }));

const { MAINTENANCE_LEASE_COLLECTION, MAINTENANCE_LEASE_MS, runMaintenance, waitingJobs } = await import("./maintenance");

let db: Db;

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  ran.count = 0;
  ran.hold = false;
  ran.release = null;
});

describe("runMaintenance", () => {
  it("runs every task, then frees the lease for the next run", async () => {
    expect((await runMaintenance(db, "a")).ran).toBe(true);
    expect(ran.count).toBe(9);
    expect((await runMaintenance(db, "b")).ran).toBe(true);
    expect(ran.count).toBe(18);
  });

  it("skips a run that overlaps another, so nothing is done twice", async () => {
    ran.hold = true;
    const first = runMaintenance(db, "scheduler-1");
    // The first run holds the lease and is inside its tasks.
    await vi.waitFor(() => expect(ran.release).not.toBeNull(), { timeout: 1000 });

    const second = await runMaintenance(db, "scheduler-2");
    expect(second).toEqual({ ran: false, reason: "lease_held", heldBy: "scheduler-1" });

    ran.release!();
    expect((await first).ran).toBe(true);
    expect(ran.count).toBe(9);
  });

  it("takes over a lease left by a run that died", async () => {
    await db.collection<{ _id: string; owner: string; expiresAt: Date }>(MAINTENANCE_LEASE_COLLECTION).insertOne({
      _id: "maintenance",
      owner: "dead",
      expiresAt: new Date(Date.now() - 1000),
    });
    expect((await runMaintenance(db, "fresh")).ran).toBe(true);
    // A lease still inside its window is respected.
    await db.collection<{ _id: string; owner: string; expiresAt: Date }>(MAINTENANCE_LEASE_COLLECTION).updateOne(
      { _id: "maintenance" },
      { $set: { owner: "alive", expiresAt: new Date(Date.now() + MAINTENANCE_LEASE_MS) } },
    );
    expect((await runMaintenance(db, "fresh")).ran).toBe(false);
  });
});

describe("waitingJobs", () => {
  it("reports jobs that are due and how long the longest has waited", async () => {
    const now = new Date("2026-12-19T12:00:00Z");
    const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);
    expect(await waitingJobs(db, now)).toEqual({ waiting: 0, oldestWaitSeconds: 0 });
    await db.collection("jobQueue").insertMany([
      { status: "queued", activeKey: "a", runAfter: ago(1200) },
      { status: "queued", activeKey: "b", runAfter: ago(60) },
      // Waiting for its retry time, so no worker should have taken it yet.
      { status: "queued", activeKey: "c", runAfter: ago(-300) },
      { status: "running", activeKey: "d", runAfter: ago(9000) },
    ]);
    expect(await waitingJobs(db, now)).toEqual({ waiting: 2, oldestWaitSeconds: 1200 });
  });
});
