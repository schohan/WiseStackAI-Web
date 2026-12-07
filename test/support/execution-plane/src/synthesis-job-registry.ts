import type { GoldenSynthesisRequest } from "@contracts";
import type { GoldenDraftSample } from "@contracts";
import type { SynthesisStatus } from "@contracts";

/**
 * Per-process in-memory synthesis job store. Lost on restart.
 */

export interface SynthesisJobEntry {
  jobId: string;
  status: SynthesisStatus;
  progress: number;
  message?: string;
  startedAt: number;
  completedAt?: number;
  abort: AbortController;
  request?: GoldenSynthesisRequest;
  draftSamples?: GoldenDraftSample[];
  /** draft_criteria jobs: the drafted criteria, and no samples. */
  draftCriteria?: string[];
  errorMessage?: string;
}

export class SynthesisJobRegistry {
  private readonly jobs = new Map<string, SynthesisJobEntry>();

  register(
    entry: Omit<SynthesisJobEntry, "abort" | "progress"> & {
      abort?: AbortController;
      progress?: number;
    },
  ): SynthesisJobEntry {
    const full: SynthesisJobEntry = {
      progress: entry.progress ?? 0,
      ...entry,
      abort: entry.abort ?? new AbortController(),
    };
    this.jobs.set(entry.jobId, full);
    return full;
  }

  get(jobId: string): SynthesisJobEntry | undefined {
    return this.jobs.get(jobId);
  }

  setStatus(
    jobId: string,
    status: SynthesisStatus,
    extra?: Partial<
      Pick<
        SynthesisJobEntry,
        "message" | "progress" | "completedAt" | "draftSamples" | "draftCriteria" | "errorMessage"
      >
    >,
  ): void {
    const entry = this.jobs.get(jobId);
    if (!entry) return;
    entry.status = status;
    if (extra?.message !== undefined) entry.message = extra.message;
    if (extra?.progress !== undefined) entry.progress = extra.progress;
    if (extra?.completedAt !== undefined) entry.completedAt = extra.completedAt;
    if (extra?.draftSamples !== undefined) entry.draftSamples = extra.draftSamples;
    if (extra?.draftCriteria !== undefined) entry.draftCriteria = extra.draftCriteria;
    if (extra?.errorMessage !== undefined) entry.errorMessage = extra.errorMessage;
  }

  cancel(jobId: string): boolean {
    const entry = this.jobs.get(jobId);
    if (!entry) return false;
    entry.abort.abort();
    return true;
  }

  remove(jobId: string): void {
    this.jobs.delete(jobId);
  }

  abortAll(): void {
    for (const entry of this.jobs.values()) entry.abort.abort();
    this.jobs.clear();
  }

  size(): number {
    return this.jobs.size;
  }

  listAll(): SynthesisJobEntry[] {
    return [...this.jobs.values()].sort((a, b) => b.startedAt - a.startedAt);
  }
}
