import { MongoServerError, type Db } from "mongodb";
import { runDueBenchmarks } from "../../features/benchmarks/workflows/runs/benchmark-scheduler";
import { runDuePromptChecks } from "../../features/drift/workflows/prompt-check/prompt-check-scheduler";
import { runDueDriftScans } from "../../features/drift/workflows/watch/drift-scheduler";
import { autoFillExamples } from "../../features/examples/example-showcase.service";
import { purgeExpiredCaseFiles } from "../../features/golden-datasets/workflows/case-files/case-files";
import { reconcileStaleExecutionJobs } from "../../features/operations/reconcile-stale-jobs";
import { purgeExpiredAuditLogs } from "../audit/audit-retention";
import { JOB_QUEUE_COLLECTION, type JobDocument } from "../job-queue/job-queue.schema";
import { runDuePlatformJobs } from "../platform-jobs/platform-job-scheduler";
import { runDueWebhookDeliveries } from "../webhook/webhook.service";

export const MAINTENANCE_LEASE_COLLECTION = "maintenanceLease";
const LEASE_ID = "maintenance";
/** Longer than any maintenance run; a run that dies holding the lease frees it after this. */
export const MAINTENANCE_LEASE_MS = 15 * 60_000;

interface MaintenanceLease {
  _id: string;
  owner: string;
  expiresAt: Date;
}

export type MaintenanceResult =
  | { ran: false; reason: "lease_held"; heldBy: string | null }
  | { ran: true; results: Record<string, unknown> };

/**
 * Jobs a worker could take now, and how long the longest has waited. `maintenance done` logs it,
 * and deploy/monitoring alerts on it: a long wait means no worker is taking jobs.
 */
export async function waitingJobs(db: Db, now: Date): Promise<{ waiting: number; oldestWaitSeconds: number }> {
  const jobs = db.collection<JobDocument>(JOB_QUEUE_COLLECTION);
  const due = { status: "queued" as const, runAfter: { $lte: now } };
  const [waiting, oldest] = await Promise.all([
    jobs.countDocuments(due),
    jobs.find(due, { projection: { runAfter: 1 } }).sort({ runAfter: 1 }).limit(1).next(),
  ]);
  return { waiting, oldestWaitSeconds: oldest ? Math.round((now.getTime() - oldest.runAfter.getTime()) / 1000) : 0 };
}

/**
 * One maintenance pass: drift scans, due answer checks and scheduled benchmarks, webhook retries, due platform jobs (registry refreshes are
 * queued for the worker), stale-job reconcile, file and audit retention, example auto-fill.
 * Holds a lease in MongoDB, so an overlapping run (two schedulers, a slow previous run) skips
 * instead of doing the work twice.
 */
export async function runMaintenance(db: Db, owner: string, now: () => Date = () => new Date()): Promise<MaintenanceResult> {
  const leases = db.collection<MaintenanceLease>(MAINTENANCE_LEASE_COLLECTION);
  const start = now();
  try {
    await leases.updateOne(
      { _id: LEASE_ID, expiresAt: { $lte: start } },
      { $set: { owner, expiresAt: new Date(start.getTime() + MAINTENANCE_LEASE_MS) } },
      { upsert: true },
    );
  } catch (error) {
    // The lease exists and hasn't expired, so the upsert tried a second document with the same id.
    if (error instanceof MongoServerError && error.code === 11000) {
      const held = await leases.findOne({ _id: LEASE_ID });
      return { ran: false, reason: "lease_held", heldBy: held?.owner ?? null };
    }
    throw error;
  }

  try {
    const [drift, answerChecks, benchmarks, webhooks, jobs, staleJobs, files, audit, examples] = await Promise.all([
      runDueDriftScans(db),
      runDuePromptChecks(db),
      runDueBenchmarks(db),
      runDueWebhookDeliveries(db),
      runDuePlatformJobs(db),
      reconcileStaleExecutionJobs(db),
      purgeExpiredCaseFiles(db),
      purgeExpiredAuditLogs(db),
      autoFillExamples(db).catch((err: unknown) => ({
        started: [],
        error: err instanceof Error ? err.message : String(err),
      })),
    ]);
    const queue = await waitingJobs(db, now());
    return { ran: true, results: { drift, answerChecks, benchmarks, webhooks, jobs, staleJobs, files, audit, examples, queue } };
  } finally {
    await leases.updateOne({ _id: LEASE_ID, owner }, { $set: { expiresAt: now() } });
  }
}
