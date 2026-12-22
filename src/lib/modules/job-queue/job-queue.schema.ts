import type { ObjectId } from "mongodb";

/**
 * Background work (Quick Compare, Quick Prompt, golden synthesis, benchmark runs, registry
 * refreshes) waiting for or held by a
 * worker. Not to be confused with `platformJobs`, which are recurring schedules.
 */
export const JOB_QUEUE_COLLECTION = "jobQueue";

export type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export const ACTIVE_JOB_STATUSES: readonly JobStatus[] = ["queued", "running"];

/** Terminal jobs are deleted this long after they finish (TTL index on `expireAt`). */
export const FINISHED_JOB_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export const DEFAULT_JOB_MAX_ATTEMPTS = 3;

export interface JobDocument<P = unknown> {
  _id: ObjectId;
  type: string;
  payload: P;
  status: JobStatus;
  /**
   * Set while the job is queued or running, removed when it finishes. A unique index on it
   * stops a second active job for the same thing (for example the same benchmark run).
   */
  activeKey?: string;
  /** The web request (or maintenance pass) that queued it, and for whom: what ties its log lines together. */
  requestId?: string;
  userId?: string;
  /** See `EnqueueJobInput.logFields`. */
  logFields?: JobLogDetails;
  /** Claims so far, including the current one. */
  attempts: number;
  maxAttempts: number;
  /** A queued job is not claimed before this time. Used for retry backoff. */
  runAfter: Date;
  leaseOwner: string | null;
  leaseExpiresAt: Date | null;
  cancelRequested: boolean;
  lastError?: string;
  createdAt: Date;
  updatedAt: Date;
  startedAt?: Date;
  finishedAt?: Date;
  expireAt?: Date;
}

/** Ids and short facts: never prompts, names or anything else a person typed. */
export type JobLogDetails = Record<string, string | number | boolean | undefined>;

/** What a log line about a job carries: its ids, and what the job is about. */
export function jobLogFields(job: JobDocument): JobLogDetails & { jobId: string; jobType: string; orgId?: string } {
  const orgId = (job.payload as { organizationId?: unknown } | null)?.organizationId;
  return {
    ...job.logFields,
    jobId: job._id.toHexString(),
    jobType: job.type,
    ...(typeof orgId === "string" ? { orgId } : {}),
  };
}

export interface EnqueueJobInput<P> {
  type: string;
  payload: P;
  /** See `JobDocument.activeKey`. */
  activeKey?: string;
  maxAttempts?: number;
  /** What the job is about, for every log line of its steps: the record's id, the run's, sizes. */
  logFields?: JobLogDetails;
}

export class JobConflictError extends Error {
  constructor(activeKey: string) {
    super(`An active job already exists for ${activeKey}`);
    this.name = "JobConflictError";
  }
}
