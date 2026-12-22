import { MongoServerError, ObjectId, type Collection, type Db, type Filter } from "mongodb";
import { asyncLocalStorage } from "../../request-context";
import { logger } from "../../shared/logger";
import {
  DEFAULT_JOB_MAX_ATTEMPTS,
  FINISHED_JOB_RETENTION_MS,
  JOB_QUEUE_COLLECTION,
  JobConflictError,
  jobLogFields,
  type EnqueueJobInput,
  type JobDocument,
  type JobStatus,
} from "./job-queue.schema";

export type CancelOutcome = "cancelled" | "cancel_requested" | "already_finished" | "not_found";

type TerminalStatus = Extract<JobStatus, "completed" | "failed" | "cancelled">;

/**
 * The job queue in MongoDB. Every state change is one conditional update, so any number of
 * workers can share the collection. Updates to a running job are fenced on `leaseOwner`:
 * a worker that lost its lease can't overwrite the new owner's state.
 */
export class JobQueueRepository {
  private readonly jobs: Collection<JobDocument>;

  constructor(
    db: Db,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.jobs = db.collection<JobDocument>(JOB_QUEUE_COLLECTION);
  }

  async enqueue<P>(input: EnqueueJobInput<P>): Promise<JobDocument<P>> {
    const now = this.now();
    const { requestId, userId } = asyncLocalStorage.getStore() ?? {};
    const doc: JobDocument<P> = {
      _id: new ObjectId(),
      type: input.type,
      payload: input.payload,
      status: "queued",
      ...(input.activeKey ? { activeKey: input.activeKey } : {}),
      ...(requestId ? { requestId } : {}),
      ...(userId ? { userId } : {}),
      ...(input.logFields ? { logFields: input.logFields } : {}),
      attempts: 0,
      maxAttempts: input.maxAttempts ?? DEFAULT_JOB_MAX_ATTEMPTS,
      runAfter: now,
      leaseOwner: null,
      leaseExpiresAt: null,
      cancelRequested: false,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await this.jobs.insertOne(doc as JobDocument);
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000 && input.activeKey) {
        logger.warn({ jobType: input.type, activeKey: input.activeKey }, "job not queued: one is already active");
        throw new JobConflictError(input.activeKey);
      }
      throw error;
    }
    logger.info(jobLogFields(doc as JobDocument), "job queued");
    return doc;
  }

  async get(id: ObjectId): Promise<JobDocument | null> {
    return this.jobs.findOne({ _id: id });
  }

  /** The most recently queued job of a type matching `filter` (for example a payload field), active or finished. */
  async latest(type: string, filter: Record<string, unknown> = {}): Promise<JobDocument | null> {
    return this.jobs.find({ type, ...filter }).sort({ createdAt: -1, _id: -1 }).limit(1).next();
  }

  async getActiveByKey(activeKey: string): Promise<JobDocument | null> {
    return this.jobs.findOne({ activeKey });
  }

  /**
   * Claims the oldest runnable job of the given types: queued and due, or running with an
   * expired lease (its worker died). Each claim counts as an attempt.
   */
  async claim(owner: string, types: readonly string[], leaseMs: number): Promise<JobDocument | null> {
    if (types.length === 0) return null;
    const now = this.now();
    return this.jobs.findOneAndUpdate(
      {
        type: { $in: [...types] },
        cancelRequested: false,
        $or: [
          { status: "queued", runAfter: { $lte: now } },
          { status: "running", leaseExpiresAt: { $lte: now } },
        ],
        $expr: { $lt: ["$attempts", "$maxAttempts"] },
      },
      {
        $set: {
          status: "running",
          leaseOwner: owner,
          leaseExpiresAt: new Date(now.getTime() + leaseMs),
          startedAt: now,
          updatedAt: now,
        },
        $inc: { attempts: 1 },
      },
      { sort: { runAfter: 1, _id: 1 }, returnDocument: "after" },
    );
  }

  /** Extends the leases this worker still holds. Returns the ids it no longer holds. */
  async renewLeases(owner: string, ids: readonly ObjectId[], leaseMs: number): Promise<ObjectId[]> {
    if (ids.length === 0) return [];
    const now = this.now();
    await this.jobs.updateMany(
      { _id: { $in: [...ids] }, status: "running", leaseOwner: owner },
      { $set: { leaseExpiresAt: new Date(now.getTime() + leaseMs), updatedAt: now } },
    );
    const held = await this.jobs
      .find({ _id: { $in: [...ids] }, status: "running", leaseOwner: owner }, { projection: { _id: 1 } })
      .toArray();
    const heldIds = new Set(held.map((job) => job._id.toHexString()));
    return ids.filter((id) => !heldIds.has(id.toHexString()));
  }

  /** Ids among `ids` that someone asked to cancel. */
  async cancelRequestedAmong(ids: readonly ObjectId[]): Promise<ObjectId[]> {
    if (ids.length === 0) return [];
    const docs = await this.jobs
      .find({ _id: { $in: [...ids] }, cancelRequested: true }, { projection: { _id: 1 } })
      .toArray();
    return docs.map((doc) => doc._id);
  }

  /**
   * A queued job is cancelled at once. A running one is flagged; its worker sees the flag,
   * aborts the handler and records `cancelled`.
   */
  async requestCancel(id: ObjectId): Promise<CancelOutcome> {
    const now = this.now();
    const queued = await this.jobs.findOneAndUpdate(
      { _id: id, status: "queued" },
      this.terminalUpdate("cancelled", now),
    );
    if (queued) {
      // Without the type, which marks a line as a step of the request that queued the job; this is another's.
      const { jobId, orgId } = jobLogFields(queued);
      logger.info({ jobId, ...(orgId ? { orgId } : {}) }, "job cancelled before it started");
      return "cancelled";
    }
    const running = await this.jobs.updateOne(
      { _id: id, status: "running" },
      { $set: { cancelRequested: true, updatedAt: now } },
    );
    if (running.matchedCount > 0) {
      logger.info({ jobId: id.toHexString() }, "job cancel requested");
      return "cancel_requested";
    }
    return (await this.jobs.countDocuments({ _id: id }, { limit: 1 })) > 0
      ? "already_finished"
      : "not_found";
  }

  /** Records a terminal status if `owner` still holds the lease. False when it doesn't. */
  async finish(id: ObjectId, owner: string, status: TerminalStatus, error?: string): Promise<boolean> {
    const result = await this.jobs.updateOne(
      { _id: id, status: "running", leaseOwner: owner },
      this.terminalUpdate(status, this.now(), error),
    );
    return result.modifiedCount > 0;
  }

  /** Puts a running job back in the queue to run again after `delayMs`. */
  async retryLater(id: ObjectId, owner: string, error: string, delayMs: number): Promise<boolean> {
    const now = this.now();
    const result = await this.jobs.updateOne(
      { _id: id, status: "running", leaseOwner: owner },
      {
        $set: {
          status: "queued",
          runAfter: new Date(now.getTime() + delayMs),
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: error,
          updatedAt: now,
        },
      },
    );
    return result.modifiedCount > 0;
  }

  /**
   * Hands a running job back on shutdown so another worker can start it straight away.
   * The attempt is given back too: stopping a worker is not the job's fault.
   */
  async release(id: ObjectId, owner: string): Promise<boolean> {
    const now = this.now();
    const result = await this.jobs.updateOne(
      { _id: id, status: "running", leaseOwner: owner },
      {
        $set: { status: "queued", runAfter: now, leaseOwner: null, leaseExpiresAt: null, updatedAt: now },
        $inc: { attempts: -1 },
      },
    );
    return result.modifiedCount > 0;
  }

  /**
   * Fails jobs whose worker died on their last attempt, and running jobs flagged for cancel
   * whose worker died, so they don't sit in `running` forever. Returns the jobs it closed.
   */
  async closeAbandoned(): Promise<JobDocument[]> {
    const closed: JobDocument[] = [];
    const abandoned: Filter<JobDocument> = {
      status: "running",
      leaseExpiresAt: { $lte: this.now() },
      $or: [{ cancelRequested: true }, { $expr: { $gte: ["$attempts", "$maxAttempts"] } }],
    };
    for (;;) {
      const now = this.now();
      const job = await this.jobs.findOne(abandoned);
      if (!job) return closed;
      const status: TerminalStatus = job.cancelRequested ? "cancelled" : "failed";
      const error = job.cancelRequested
        ? undefined
        : `Worker stopped responding (attempt ${job.attempts} of ${job.maxAttempts})`;
      const updated = await this.jobs.findOneAndUpdate(
        { _id: job._id, status: "running", leaseExpiresAt: job.leaseExpiresAt },
        this.terminalUpdate(status, now, error),
        { returnDocument: "after" },
      );
      if (updated) closed.push(updated);
    }
  }

  private terminalUpdate(status: TerminalStatus, now: Date, error?: string) {
    return {
      $set: {
        status,
        leaseOwner: null,
        leaseExpiresAt: null,
        finishedAt: now,
        expireAt: new Date(now.getTime() + FINISHED_JOB_RETENTION_MS),
        updatedAt: now,
        ...(error ? { lastError: error } : {}),
      },
      $unset: { activeKey: "" as const },
    };
  }
}
