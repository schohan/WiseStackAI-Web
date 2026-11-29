import type { QuickCompareRunRequest } from "@contracts";
import type { QuickCompareRunOutput } from "@contracts";
import type { ExecutionStatus } from "@contracts";

export interface TrialJobEntry {
  jobId: string;
  status: ExecutionStatus;
  progress: number;
  message?: string;
  startedAt: number;
  completedAt?: number;
  abort: AbortController;
  request?: QuickCompareRunRequest;
  scenarioName?: string;
  outputs?: QuickCompareRunOutput[];
  errorMessage?: string;
}

export class TrialJobRegistry {
  private readonly jobs = new Map<string, TrialJobEntry>();

  register(
    entry: Omit<TrialJobEntry, "abort" | "progress"> & {
      abort?: AbortController;
      progress?: number;
    },
  ): TrialJobEntry {
    const full: TrialJobEntry = {
      progress: entry.progress ?? 0,
      ...entry,
      abort: entry.abort ?? new AbortController(),
    };
    this.jobs.set(entry.jobId, full);
    return full;
  }

  get(jobId: string): TrialJobEntry | undefined {
    return this.jobs.get(jobId);
  }

  setStatus(
    jobId: string,
    status: ExecutionStatus,
    extra?: Partial<
      Pick<
        TrialJobEntry,
        "message" | "progress" | "completedAt" | "outputs" | "errorMessage"
      >
    >,
  ): void {
    const entry = this.jobs.get(jobId);
    if (!entry) return;
    entry.status = status;
    if (extra?.message !== undefined) entry.message = extra.message;
    if (extra?.progress !== undefined) entry.progress = extra.progress;
    if (extra?.completedAt !== undefined) entry.completedAt = extra.completedAt;
    if (extra?.outputs !== undefined) entry.outputs = extra.outputs;
    if (extra?.errorMessage !== undefined) entry.errorMessage = extra.errorMessage;
  }

  cancel(jobId: string): boolean {
    const entry = this.jobs.get(jobId);
    if (!entry) return false;
    entry.abort.abort();
    return true;
  }

  abortAll(): void {
    for (const entry of this.jobs.values()) entry.abort.abort();
    this.jobs.clear();
  }

  listAll(): TrialJobEntry[] {
    return [...this.jobs.values()].sort((a, b) => b.startedAt - a.startedAt);
  }
}
