import type { ExecutionStatus } from "@contracts";

/**
 * Per-process in-memory record of in-flight runs. Lost on restart.
 * That matches the real Execution Plane's contract: the Control Plane is
 * the durable source of truth, the Execution Plane is stateless.
 */

export interface JobEntry {
  runId: string;
  status: ExecutionStatus;
  startedAt: number;
  abort: AbortController;
  scenarioName: string;
}

export class JobRegistry {
  private readonly jobs = new Map<string, JobEntry>();

  register(entry: Omit<JobEntry, "abort"> & { abort?: AbortController }): JobEntry {
    const full: JobEntry = {
      ...entry,
      abort: entry.abort ?? new AbortController(),
    };
    this.jobs.set(entry.runId, full);
    return full;
  }

  get(runId: string): JobEntry | undefined {
    return this.jobs.get(runId);
  }

  setStatus(runId: string, status: ExecutionStatus): void {
    const entry = this.jobs.get(runId);
    if (entry) entry.status = status;
  }

  cancel(runId: string): boolean {
    const entry = this.jobs.get(runId);
    if (!entry) return false;
    entry.abort.abort();
    return true;
  }

  remove(runId: string): void {
    this.jobs.delete(runId);
  }

  abortAll(): void {
    for (const entry of this.jobs.values()) entry.abort.abort();
    this.jobs.clear();
  }

  size(): number {
    return this.jobs.size;
  }
}
