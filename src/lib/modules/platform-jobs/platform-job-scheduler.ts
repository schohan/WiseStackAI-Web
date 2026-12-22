import { type Collection, type Db, ObjectId } from "mongodb";
import { randomUUID } from "node:crypto";
import { RegistryRefreshService } from "../../features/model-ingestion/workflows/job-management/registry-refresh.service";
import { RegistryRefreshJobConflictError } from "../../features/model-ingestion/workflows/job-management/registry-refresh.schema";
import { computeNextRunAt } from "./platform-job-schedule";
import {
  PLATFORM_JOBS_COLLECTION,
  type PlatformJobDocument,
} from "./platform-job.schema";
import { logger } from "../../shared/logger";

const LEASE_MS = 15 * 60_000;
const MAX_PER_TICK = 50;

export interface PlatformJobSchedulerResult {
  ran: string[];
  skipped: string[];
  failed: string[];
}

export async function runDuePlatformJobs(
  db: Db,
  now = new Date(),
  deps?: {
    trigger?: (db: Db, job: PlatformJobDocument) => Promise<"ran" | "skipped">;
  },
): Promise<PlatformJobSchedulerResult> {
  const result: PlatformJobSchedulerResult = { ran: [], skipped: [], failed: [] };
  const col = db.collection<PlatformJobDocument>(PLATFORM_JOBS_COLLECTION);

  for (let count = 0; count < MAX_PER_TICK; count += 1) {
    const leaseId = randomUUID();
    const job = await col.findOneAndUpdate(
      {
        enabled: true,
        nextRunAt: { $lte: now },
        $or: [
          { schedulerLeaseExpiresAt: { $exists: false } },
          { schedulerLeaseExpiresAt: { $lte: now } },
        ],
      },
      {
        $set: {
          schedulerLeaseId: leaseId,
          schedulerLeaseExpiresAt: new Date(now.getTime() + LEASE_MS),
        },
      },
      { sort: { nextRunAt: 1 }, returnDocument: "after" },
    );
    if (!job) break;

    const nextRunAt = computeNextRunAt(job.schedule, now);
    try {
      const outcome = deps?.trigger
        ? await deps.trigger(db, job)
        : await triggerScheduledJob(db, job);
      if (outcome === "skipped") {
        result.skipped.push(job._id.toString());
        await release(col, job._id, leaseId, { nextRunAt, updatedAt: now });
      } else {
        result.ran.push(job._id.toString());
        await release(
          col,
          job._id,
          leaseId,
          { nextRunAt, lastScheduledAt: now, lastRunAt: now, updatedAt: now },
          ["lastError"],
        );
      }
    } catch (err) {
      result.failed.push(job._id.toString());
      const message = err instanceof Error ? err.message : "Scheduled run failed";
      logger.error({ err, platformJobId: job._id.toString(), type: job.type }, "scheduled platform job failed");
      await release(col, job._id, leaseId, {
        nextRunAt,
        lastError: message,
        updatedAt: now,
      });
    }
  }

  return result;
}

async function triggerScheduledJob(db: Db, job: PlatformJobDocument): Promise<"ran" | "skipped"> {
  if (job.type !== "registry_refresh") {
    throw new Error(`Unsupported job type: ${job.type}`);
  }
  try {
    await new RegistryRefreshService(db).triggerJob(
      {
        providerConnectionIds: job.config.providerConnectionIds,
        trigger: "scheduled",
        platformJobId: job._id,
      },
      { headers: new Headers(), actorId: job.createdBy },
    );
    return "ran";
  } catch (err) {
    if (err instanceof RegistryRefreshJobConflictError) return "skipped";
    throw err;
  }
}

async function release(
  col: Collection<PlatformJobDocument>,
  id: ObjectId,
  leaseId: string,
  set: Record<string, unknown>,
  unset: string[] = [],
): Promise<void> {
  const update: Record<string, unknown> = {
    $set: set,
    $unset: {
      schedulerLeaseId: "",
      schedulerLeaseExpiresAt: "",
      ...Object.fromEntries(unset.map((field) => [field, ""])),
    },
  };
  await col.updateOne({ _id: id, schedulerLeaseId: leaseId }, update);
}
