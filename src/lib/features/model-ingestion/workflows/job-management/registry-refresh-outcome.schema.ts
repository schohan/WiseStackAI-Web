import type { ObjectId } from "mongodb";

export const REGISTRY_REFRESH_OUTCOMES_COLLECTION = "registryRefreshOutcomes";

export const REFRESH_HISTORY_LIMIT = 8;

export type RegistryRefreshOutcomeKind = "created" | "updated" | "skipped" | "error";

export type RegistryRefreshPhase = "ingest" | "endpoints" | "artificial_analysis";

export interface RegistryRefreshOutcomeDocument {
  _id: ObjectId;
  jobId: ObjectId;
  openRouterId: string;
  stagedModelId?: ObjectId;
  providerSlug?: string;
  outcome: RegistryRefreshOutcomeKind;
  phase: RegistryRefreshPhase;
  message?: string;
  at: Date;
}

export interface RefreshOutcomeEvent {
  jobId: string;
  at: string;
  outcome: RegistryRefreshOutcomeKind;
  phase: RegistryRefreshPhase;
  message?: string;
}

export interface RefreshRunSummary {
  jobId: string;
  at: string;
  outcome: RegistryRefreshOutcomeKind;
  message?: string;
}

const OUTCOME_RANK: Record<RegistryRefreshOutcomeKind, number> = {
  created: 1,
  updated: 2,
  skipped: 3,
  error: 4,
};

export function worseRefreshOutcome(
  current: RegistryRefreshOutcomeKind,
  next: RegistryRefreshOutcomeKind,
): RegistryRefreshOutcomeKind {
  return OUTCOME_RANK[next] > OUTCOME_RANK[current] ? next : current;
}

/** Collapse per-phase events into one row per job, worst outcome first. */
export function summarizeRefreshRuns(
  events: ReadonlyArray<RefreshOutcomeEvent>,
  limit = REFRESH_HISTORY_LIMIT,
): RefreshRunSummary[] {
  const byJob = new Map<string, RefreshOutcomeEvent[]>();
  for (const event of events) {
    const list = byJob.get(event.jobId) ?? [];
    list.push(event);
    byJob.set(event.jobId, list);
  }

  const runs: RefreshRunSummary[] = [];
  for (const [jobId, list] of byJob) {
    const latest = [...list].sort((a, b) => b.at.localeCompare(a.at))[0]!;
    const worst = [...list].sort(
      (a, b) => OUTCOME_RANK[b.outcome] - OUTCOME_RANK[a.outcome],
    )[0]!;
    runs.push({
      jobId,
      at: latest.at,
      outcome: worst.outcome,
      message: worst.message ?? latest.message,
    });
  }

  runs.sort((a, b) => b.at.localeCompare(a.at));
  return runs.slice(0, limit);
}

export function refreshOutcomeLabel(outcome: string): string {
  switch (outcome) {
    case "created":
      return "Created";
    case "updated":
      return "Updated";
    case "skipped":
      return "Not updated";
    case "error":
      return "Error";
    default:
      return outcome;
  }
}
