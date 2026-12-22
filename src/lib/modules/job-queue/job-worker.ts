import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import type { ObjectId } from "mongodb";
import type { Logger } from "pino";
import { withRequestContext } from "../../request-context";
import type { JobQueueRepository } from "./job-queue.repository";
import { jobLogFields, type JobDocument } from "./job-queue.schema";

export interface JobContext<P> {
  job: JobDocument<P>;
  payload: P;
  /** Aborts when the job is cancelled, its lease is lost, or the worker is shutting down. */
  signal: AbortSignal;
}

export type JobEndOutcome = "failed" | "cancelled";

export interface JobHandler<P = unknown> {
  /** Does the work and writes its results. Returning means the job completed. */
  run(ctx: JobContext<P>): Promise<void>;
  /**
   * Called once when the job ends without completing, wherever that is decided: a handler
   * error, a cancel, or a worker that died. Use it to mark the product record (run,
   * synthesis job, comparison) failed or cancelled.
   */
  onEnd?(job: JobDocument<P>, outcome: JobEndOutcome, error?: string): Promise<void>;
}

/** Throw from a handler to run the job again later, if it has attempts left. */
export class RetryableJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetryableJobError";
  }
}

export interface JobWorkerOptions {
  /** How many jobs this process runs at once. */
  concurrency: number;
  leaseMs: number;
  /** How long to wait between claim attempts when the queue is empty. */
  pollMs: number;
  /** How often to look for cancel requests on the jobs this worker holds. */
  cancelCheckMs: number;
  /** On stop, how long running jobs get to finish before they are handed back. */
  drainMs: number;
}

type AbortReason = "cancelled" | "lease_lost" | "shutdown";

interface ActiveJob {
  job: JobDocument;
  controller: AbortController;
  done: Promise<void>;
}

/**
 * Claims jobs from the queue and runs their handlers. Holds no state another process needs:
 * leases, cancel flags and results all live in MongoDB, so any number of workers can run.
 */
export class JobWorker {
  readonly owner = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  private readonly active = new Map<string, ActiveJob>();
  private running = false;
  private loop: Promise<void> | null = null;
  private timers: NodeJS.Timeout[] = [];
  private wake: (() => void) | null = null;

  constructor(
    private readonly queue: JobQueueRepository,
    private readonly handlers: ReadonlyMap<string, JobHandler>,
    private readonly options: JobWorkerOptions,
    private readonly log: Logger,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.timers = [
      setInterval(() => void this.renewLeases(), Math.max(1000, Math.floor(this.options.leaseMs / 3))),
      setInterval(() => void this.checkCancels(), this.options.cancelCheckMs),
    ];
    this.loop = this.claimLoop();
    this.log.info({ owner: this.owner, types: [...this.handlers.keys()], ...this.options }, "job worker started");
  }

  /** Stops claiming, lets running jobs finish for up to `drainMs`, then hands the rest back. */
  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    this.wake?.();
    await this.loop;

    const drained = Promise.all([...this.active.values()].map((entry) => entry.done));
    let timer: NodeJS.Timeout | undefined;
    const timedOut = await Promise.race([
      drained.then(() => false),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(true), this.options.drainMs);
      }),
    ]);
    clearTimeout(timer);
    if (timedOut) {
      for (const entry of this.active.values()) entry.controller.abort("shutdown" satisfies AbortReason);
      await drained;
    }
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
    this.log.info({ owner: this.owner, handedBack: timedOut }, "job worker stopped");
  }

  get activeCount(): number {
    return this.active.size;
  }

  private async claimLoop(): Promise<void> {
    const types = [...this.handlers.keys()];
    while (this.running) {
      try {
        await this.closeAbandoned();
        while (this.running && this.active.size < this.options.concurrency) {
          const job = await this.queue.claim(this.owner, types, this.options.leaseMs);
          if (!job) break;
          this.begin(job);
        }
      } catch (error) {
        this.log.error({ err: error }, "job claim failed");
      }
      if (this.running) await this.idle();
    }
  }

  /** Waits `pollMs`, or less if a job finishes or `stop` is called. */
  private idle(): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.wake = null;
        resolve();
      };
      const timer = setTimeout(done, this.options.pollMs);
      this.wake = done;
    });
  }

  private begin(job: JobDocument): void {
    const controller = new AbortController();
    const key = job._id.toHexString();
    const done = inJobContext(job, () => this.execute(job, controller)).finally(() => {
      this.active.delete(key);
      if (this.running) this.wake?.();
    });
    this.active.set(key, { job, controller, done });
  }

  private async execute(job: JobDocument, controller: AbortController): Promise<void> {
    const handler = this.handlers.get(job.type);
    const log = this.log.child({ ...jobLogFields(job), attempt: job.attempts, maxAttempts: job.maxAttempts });
    const startedAt = performance.now();
    const durationMs = () => Math.round(performance.now() - startedAt);
    if (!handler) {
      await this.end(job, undefined, "failed", `No handler for job type ${job.type}`, log);
      return;
    }

    try {
      const waitedMs = Math.max(0, (job.startedAt?.getTime() ?? 0) - job.runAfter.getTime());
      log.info({ worker: this.owner, waitedMs }, "job started");
      await handler.run({ job, payload: job.payload, signal: controller.signal });
      if (controller.signal.aborted) throw controller.signal.reason;
      if (await this.queue.finish(job._id, this.owner, "completed")) log.info({ durationMs: durationMs() }, "job completed");
      else log.warn({ durationMs: durationMs() }, "job finished after its lease was lost; result kept by the new owner");
    } catch (error) {
      const reason = controller.signal.aborted ? (controller.signal.reason as AbortReason) : null;
      if (reason === "shutdown") {
        await this.queue.release(job._id, this.owner);
        log.info({ durationMs: durationMs() }, "job handed back on shutdown");
      } else if (reason === "lease_lost") {
        log.warn({ durationMs: durationMs() }, "job aborted: lease lost");
      } else if (reason === "cancelled") {
        await this.end(job, handler, "cancelled", undefined, log);
      } else if (error instanceof RetryableJobError && job.attempts < job.maxAttempts) {
        const delayMs = Math.min(30_000 * 2 ** (job.attempts - 1), 5 * 60_000);
        await this.queue.retryLater(job._id, this.owner, error.message, delayMs);
        log.warn({ err: error, delayMs, durationMs: durationMs() }, "job will retry");
      } else {
        await this.end(job, handler, "failed", errorMessage(error), log.child({ durationMs: durationMs() }), error);
      }
    }
  }

  private async end(
    job: JobDocument,
    handler: JobHandler | undefined,
    outcome: "failed" | "cancelled",
    error: string | undefined,
    log: Logger,
    cause: unknown = error,
  ): Promise<void> {
    if (!(await this.queue.finish(job._id, this.owner, outcome, error))) return;
    if (outcome === "failed") log.error({ err: cause }, "job failed");
    else log.info("job cancelled");
    await this.notifyEnd(job, handler, outcome, error);
  }

  private async closeAbandoned(): Promise<void> {
    for (const job of await this.queue.closeAbandoned()) {
      const outcome = job.status === "cancelled" ? "cancelled" : "failed";
      await inJobContext(job, async () => {
        this.log.warn({ ...jobLogFields(job), outcome, error: job.lastError }, "closed abandoned job");
        await this.notifyEnd(job, this.handlers.get(job.type), outcome, job.lastError);
      });
    }
  }

  private async notifyEnd(
    job: JobDocument,
    handler: JobHandler | undefined,
    outcome: JobEndOutcome,
    error: string | undefined,
  ): Promise<void> {
    try {
      await handler?.onEnd?.(job, outcome, error);
    } catch (err) {
      this.log.error({ err, jobId: job._id.toHexString() }, "job onEnd hook failed");
    }
  }

  private async renewLeases(): Promise<void> {
    try {
      const lost = await this.queue.renewLeases(this.owner, this.activeIds(), this.options.leaseMs);
      this.abort(lost, "lease_lost");
    } catch (error) {
      this.log.error({ err: error }, "job lease renewal failed");
    }
  }

  private async checkCancels(): Promise<void> {
    try {
      this.abort(await this.queue.cancelRequestedAmong(this.activeIds()), "cancelled");
    } catch (error) {
      this.log.error({ err: error }, "job cancel check failed");
    }
  }

  private activeIds(): ObjectId[] {
    return [...this.active.values()].map((entry) => entry.job._id);
  }

  private abort(ids: readonly ObjectId[], reason: AbortReason): void {
    for (const id of ids) {
      const entry = this.active.get(id.toHexString());
      if (entry && !entry.controller.signal.aborted) entry.controller.abort(reason);
    }
  }
}

/** Runs `fn` as part of the request that queued the job, so every line it logs can be traced back to it. */
function inJobContext<T>(job: JobDocument, fn: () => Promise<T>): Promise<T> {
  const { jobId, orgId } = jobLogFields(job);
  return withRequestContext(fn, job.requestId ?? `job-${jobId}`, { jobId, orgId, userId: job.userId });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
