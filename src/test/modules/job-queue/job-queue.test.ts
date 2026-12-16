import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pino from "pino";
import type { Db } from "mongodb";
import { migration042JobQueue } from "../../../lib/db/migrations/042-job-queue";
import { JobQueueRepository } from "../../../lib/modules/job-queue/job-queue.repository";
import { JobConflictError, type JobDocument } from "../../../lib/modules/job-queue/job-queue.schema";
import {
  JobWorker,
  RetryableJobError,
  type JobEndOutcome,
  type JobHandler,
  type JobWorkerOptions,
} from "../../../lib/modules/job-queue/job-worker";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb";

const silent = pino({ level: "silent" });
const FAST: JobWorkerOptions = { concurrency: 2, leaseMs: 1_000, pollMs: 20, cancelCheckMs: 20, drainMs: 2_000 };

let db: Db;
const workers: JobWorker[] = [];

beforeAll(async () => {
  db = await setupTestDb();
  await migration042JobQueue.up(db);
});
afterAll(async () => {
  await Promise.all(workers.splice(0).map((worker) => worker.stop()));
  await teardownTestDb();
});
beforeEach(async () => {
  await Promise.all(workers.splice(0).map((worker) => worker.stop()));
  await clearTestDb();
});

function repo(now?: () => Date) {
  return new JobQueueRepository(db, now);
}

function startWorker(handlers: Record<string, JobHandler>, options: Partial<JobWorkerOptions> = {}) {
  const worker = new JobWorker(
    repo(),
    new Map(Object.entries(handlers)),
    { ...FAST, ...options },
    silent,
  );
  workers.push(worker);
  worker.start();
  return worker;
}

async function waitFor<T>(read: () => Promise<T>, done: (value: T) => boolean, timeoutMs = 5_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() > deadline) throw new Error(`Timed out; last value: ${JSON.stringify(value)}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const jobStatus = (job: JobDocument) => () => repo().get(job._id);

/** A handler that runs until its signal aborts. */
function untilAborted(onEnd?: JobHandler["onEnd"]): JobHandler {
  return {
    run: ({ signal }) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))),
    onEnd,
  };
}

describe("JobQueueRepository", () => {
  it("allows one active job per key, and another once it finishes", async () => {
    const queue = repo();
    await queue.enqueue({ type: "t", payload: {}, activeKey: "run:1" });
    await expect(queue.enqueue({ type: "t", payload: {}, activeKey: "run:1" })).rejects.toBeInstanceOf(
      JobConflictError,
    );

    const job = await queue.claim("w1", ["t"], 1_000);
    expect(await queue.finish(job!._id, "w1", "completed")).toBe(true);
    await expect(queue.enqueue({ type: "t", payload: {}, activeKey: "run:1" })).resolves.toBeDefined();
  });

  it("lets exactly one of many racing claims win", async () => {
    await repo().enqueue({ type: "t", payload: {} });
    const claims = await Promise.all(
      Array.from({ length: 10 }, (_, i) => repo().claim(`w${i}`, ["t"], 1_000)),
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  it("reclaims a job whose lease expired, and fences off the old owner", async () => {
    let now = new Date("2026-12-11T00:00:00Z");
    const queue = repo(() => now);
    await queue.enqueue({ type: "t", payload: {} });
    const first = await queue.claim("dead", ["t"], 60_000);
    expect(await queue.claim("other", ["t"], 60_000)).toBeNull();

    now = new Date(now.getTime() + 61_000);
    const second = await queue.claim("other", ["t"], 60_000);
    expect(second?._id).toEqual(first?._id);
    expect(second?.attempts).toBe(2);
    expect(await queue.finish(first!._id, "dead", "completed")).toBe(false);
    expect(await queue.finish(first!._id, "other", "completed")).toBe(true);
  });

  it("fails a job whose worker died on its last attempt", async () => {
    let now = new Date("2026-12-11T00:00:00Z");
    const queue = repo(() => now);
    const job = await queue.enqueue({ type: "t", payload: {}, maxAttempts: 1 });
    await queue.claim("dead", ["t"], 60_000);
    now = new Date(now.getTime() + 61_000);

    expect(await queue.claim("other", ["t"], 60_000)).toBeNull();
    const closed = await queue.closeAbandoned();
    expect(closed.map((j) => j._id)).toEqual([job._id]);
    expect(closed[0]).toMatchObject({ status: "failed", lastError: "Worker stopped responding (attempt 1 of 1)" });
  });

  it("cancels a queued job at once and flags a running one", async () => {
    const queue = repo();
    const queued = await queue.enqueue({ type: "t", payload: {}, activeKey: "k" });
    expect(await queue.requestCancel(queued._id)).toBe("cancelled");
    expect(await queue.get(queued._id)).toMatchObject({ status: "cancelled" });
    expect((await queue.get(queued._id))?.activeKey).toBeUndefined();
    expect(await queue.requestCancel(queued._id)).toBe("already_finished");

    const running = await queue.enqueue({ type: "t", payload: {} });
    await queue.claim("w", ["t"], 1_000);
    expect(await queue.requestCancel(running._id)).toBe("cancel_requested");
    expect(await queue.get(running._id)).toMatchObject({ status: "running", cancelRequested: true });
  });
});

describe("JobWorker", () => {
  it("runs each job exactly once across two workers", async () => {
    const runs = new Map<string, number>();
    const handler: JobHandler<{ n: number }> = {
      async run({ payload }) {
        runs.set(String(payload.n), (runs.get(String(payload.n)) ?? 0) + 1);
        await new Promise((resolve) => setTimeout(resolve, 30));
      },
    };
    startWorker({ t: handler });
    startWorker({ t: handler });
    const queue = repo();
    const jobs = await Promise.all(Array.from({ length: 8 }, (_, n) => queue.enqueue({ type: "t", payload: { n } })));

    for (const job of jobs) await waitFor(jobStatus(job), (j) => j?.status === "completed");
    expect([...runs.values()]).toEqual(Array(8).fill(1));
  });

  it("stops a running job when it is cancelled", async () => {
    const ends: JobEndOutcome[] = [];
    startWorker({ t: untilAborted(async (_job, outcome) => void ends.push(outcome)) });
    const job = await repo().enqueue({ type: "t", payload: {} });
    await waitFor(jobStatus(job), (j) => j?.status === "running");

    expect(await repo().requestCancel(job._id)).toBe("cancel_requested");
    await waitFor(jobStatus(job), (j) => j?.status === "cancelled", 1_000);
    // onEnd runs just after the status is written.
    await waitFor(async () => ends, (e) => e.length === 1);
    expect(ends).toEqual(["cancelled"]);
  });

  it("marks a job failed when its handler throws, and tells the handler", async () => {
    const ends: Array<[JobEndOutcome, string | undefined]> = [];
    startWorker({
      t: {
        run: async () => {
          throw new Error("provider exploded");
        },
        onEnd: async (_job, outcome, error) => void ends.push([outcome, error]),
      },
    });
    const job = await repo().enqueue({ type: "t", payload: {} });
    const done = await waitFor(jobStatus(job), (j) => j?.status === "failed");
    expect(done).toMatchObject({ lastError: "provider exploded", attempts: 1 });
    await waitFor(async () => ends, (e) => e.length === 1);
    expect(ends).toEqual([["failed", "provider exploded"]]);
  });

  it("requeues a job that throws RetryableJobError", async () => {
    startWorker({
      t: {
        run: async () => {
          throw new RetryableJobError("rate limited");
        },
      },
    });
    const job = await repo().enqueue({ type: "t", payload: {} });
    const retried = await waitFor(jobStatus(job), (j) => j?.status === "queued" && j.attempts === 1);
    expect(retried?.lastError).toBe("rate limited");
    expect(retried!.runAfter.getTime()).toBeGreaterThan(Date.now() + 20_000);
  });

  it("lets running jobs finish on stop", async () => {
    const worker = startWorker({ t: { run: () => new Promise((resolve) => setTimeout(resolve, 100)) } });
    const job = await repo().enqueue({ type: "t", payload: {} });
    await waitFor(jobStatus(job), (j) => j?.status === "running");
    await worker.stop();
    expect(await repo().get(job._id)).toMatchObject({ status: "completed" });
  });

  it("hands unfinished jobs back on stop so another worker picks them up", async () => {
    const first = startWorker({ t: untilAborted() }, { drainMs: 50 });
    const job = await repo().enqueue({ type: "t", payload: {} });
    await waitFor(jobStatus(job), (j) => j?.status === "running");
    await first.stop();
    expect(await repo().get(job._id)).toMatchObject({ status: "queued", attempts: 0, leaseOwner: null });

    const second = startWorker({ t: { run: async () => {} } });
    await waitFor(jobStatus(job), (j) => j?.status === "completed");
    // The worker frees its slot just after writing the status.
    await waitFor(async () => second.activeCount, (n) => n === 0);
  });

  it("closes a job abandoned by a dead worker and tells the handler", async () => {
    const queue = repo();
    const job = await queue.enqueue({ type: "t", payload: {}, maxAttempts: 1 });
    await queue.claim("dead", ["t"], 1);
    await new Promise((resolve) => setTimeout(resolve, 5));

    const ends: JobEndOutcome[] = [];
    startWorker({ t: { run: async () => {}, onEnd: async (_job, outcome) => void ends.push(outcome) } });
    await waitFor(jobStatus(job), (j) => j?.status === "failed");
    await waitFor(async () => ends, (e) => e.length === 1);
    expect(ends).toEqual(["failed"]);
  });
});
