import type { EvalSubmitPayload } from "@contracts";
import type { ExecutionStatus } from "@contracts";
import type { StoredJobResults } from "./result-generator";

/**
 * Per-process in-memory job store. Lost on restart.
 */

export interface JobEntry {
  runId: string;
  status: ExecutionStatus;
  progress: number;
  message?: string;
  startedAt: number;
  completedAt?: number;
  abort: AbortController;
  scenarioName: string;
  payload?: EvalSubmitPayload;
  results?: StoredJobResults;
  errorMessage?: string;
}

export class JobRegistry {
  private readonly jobs = new Map<string, JobEntry>();

  register(entry: Omit<JobEntry, "abort" | "progress"> & { abort?: AbortController; progress?: number }): JobEntry {
    const full: JobEntry = {
      progress: entry.progress ?? 0,
      ...entry,
      abort: entry.abort ?? new AbortController(),
    };
    this.jobs.set(entry.runId, full);
    return full;
  }

  get(runId: string): JobEntry | undefined {
    return this.jobs.get(runId);
  }

  setStatus(runId: string, status: ExecutionStatus, extra?: Partial<Pick<JobEntry, "message" | "progress" | "completedAt" | "results" | "errorMessage">>): void {
    const entry = this.jobs.get(runId);
    if (!entry) return;
    entry.status = status;
    if (extra?.message !== undefined) entry.message = extra.message;
    if (extra?.progress !== undefined) entry.progress = extra.progress;
    if (extra?.completedAt !== undefined) entry.completedAt = extra.completedAt;
    if (extra?.results !== undefined) entry.results = extra.results;
    if (extra?.errorMessage !== undefined) entry.errorMessage = extra.errorMessage;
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

  listAll(): JobEntry[] {
    return [...this.jobs.values()].sort((a, b) => b.startedAt - a.startedAt);
  }
}
