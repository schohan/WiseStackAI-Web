import type { MustHaves } from "./must-haves";
import type { ProviderUsage } from "./provider-usage";

export interface QuickCompareSnapshotModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  rank: number;
  finalScore: number;
}

export interface QuickCompareOutput {
  inferenceId: string;
  text?: string;
  assets?: Array<{
    kind: "image" | "audio" | "video";
    url: string;
    mimeType?: string;
    alt?: string;
    posterUrl?: string;
  }>;
  latencyMs?: number;
  tokenCount?: number;
  inputTokenCount?: number;
  outputTokenCount?: number;
  usage?: ProviderUsage;
  observedTestRunCostUsd?: number;
  tokenCostAssumption?: string;
  costProjection?: {
    projectedCostPerRequestUsd: number | null;
    projectedMonthlyCostUsd: number | null;
    projectedAnnualCostUsd: number | null;
  };
  error?: string;
}

export interface QuickCompareJudgment {
  id: string;
  leftInferenceId: string;
  rightInferenceId: string;
  preference: "left" | "right" | "tie" | "both_poor";
  stars?: { left?: 1 | 2 | 3 | 4 | 5; right?: 1 | 2 | 3 | 4 | 5 };
  rater: "user" | "llm_judge";
  createdAt: string;
  createdBy?: string;
}

/** An image or PDF page sent with the prompt. */
export interface QuickCompareAttachment {
  fileId: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

/** The model a member chose from a comparison, under the name they gave it. */
export interface QuickCompareChoice {
  name: string;
  note?: string;
  chosenBy?: string;
  chosenAt: string;
}

export interface QuickCompareRun {
  id: string;
  prompt: string;
  attachments?: QuickCompareAttachment[];
  models: QuickCompareSnapshotModel[];
  outputs: QuickCompareOutput[];
  /** Votes cast on this run. Absent on runs finished before votes were kept. */
  judgments?: QuickCompareJudgment[];
  status: string;
  runner?: "mock" | "live";
  errorMessage?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
}

export interface QuickCompareRecord {
  _id: string;
  projectId: string;
  teamId?: string | null;
  /** Benchmark scenario this compare tests; null or absent means General. */
  scenarioId?: string | null;
  categoryId: string;
  name?: string;
  prompt: string;
  context?: string;
  /** Images or PDF pages sent with the prompt. */
  attachments?: QuickCompareAttachment[];
  promptTemplateId?: string;
  /** Prompt version the text came from. */
  promptTemplateVersion?: number;
  /** The text was changed after it was filled in from the saved prompt. */
  promptTemplateEdited?: boolean;
  promptProvenance?: string | null;
  currentRunId?: string;
  runs?: QuickCompareRun[];
  models: QuickCompareSnapshotModel[];
  runner?: "mock" | "live";
  outputs: QuickCompareOutput[];
  planningScenario?: {
    name: string;
    source: "workload_profile" | "inline";
  };
  judgments?: QuickCompareJudgment[];
  status: string;
  archivedAt?: string;
  progress: { completed: number; total: number };
  winnerInferenceId?: string;
  winnerRunId?: string;
  winnerModelId?: string;
  /** Models kept to test on a dataset. */
  finalistInferenceIds?: string[];
  /** Limits on cost and speed; absent when there are none. */
  mustHaves?: MustHaves;
  choice?: QuickCompareChoice;
  choiceHistory?: Array<QuickCompareChoice & { inferenceId: string; runId?: string; replacedAt: string }>;
  creditsEstimated: number;
  creditsCharged: number;
  errorMessage?: string;
  /** Person who created the match, when their profile can be resolved. */
  creator?: {
    name: string | null;
    email: string | null;
  } | null;
  createdAt: string;
  updatedAt?: string;
  completedAt?: string;
}

export interface QuickCompareAccess {
  enabled: boolean;
  canRead: boolean;
  canRun: boolean;
}

export async function fetchQuickCompareAccess(orgId: string): Promise<QuickCompareAccess> {
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/access`);
  if (!res.ok) return { enabled: false, canRead: false, canRun: false };
  return (await res.json()) as QuickCompareAccess;
}

/** Non-archived Quick Compares in one project, for its card on the Projects page. */
export interface QuickCompareProjectSummary {
  total: number;
  completed: number;
  /** Queued or running now. */
  running: number;
  /** Comparisons with a model chosen. */
  withChoice: number;
  lastUpdatedAt: string;
}

/**
 * Quick Compare counts for many projects in one request, keyed by project id. Empty when the feature is
 * off or the viewer cannot read Quick Compares, so cards fall back to benchmark data.
 */
export async function fetchQuickCompareSummaries(
  orgId: string,
  projectIds: string[],
): Promise<Record<string, QuickCompareProjectSummary>> {
  if (projectIds.length === 0) return {};
  const params = new URLSearchParams({ projectIds: projectIds.join(",") });
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/summary?${params}`).catch(() => null);
  if (!res?.ok) return {};
  const data = (await res.json().catch(() => ({}))) as {
    summaries?: Record<string, QuickCompareProjectSummary>;
  };
  return data.summaries ?? {};
}

export async function listProjectQuickCompares(
  orgId: string,
  projectId: string,
  options?: { archived?: boolean },
): Promise<QuickCompareRecord[]> {
  const params = new URLSearchParams({ projectId: projectId });
  if (options?.archived) params.set("archived", "true");
  const res = await fetch(`/api/orgs/${orgId}/quick-compare?${params}`);
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as Record<string, string>;
    throw new Error(data.error ?? "Failed to load matches");
  }
  const data = (await res.json()) as { trials: QuickCompareRecord[] };
  return data.trials ?? [];
}

export async function createQuickCompare(
  orgId: string,
  input: {
    projectId: string;
    /** Scenario id, or null for General. */
    scenarioId?: string | null;
    categoryId: string;
    name?: string;
    prompt: string;
    context?: string;
    /** Images or PDF pages sent with the prompt. */
    attachmentFileIds?: string[];
    promptTemplateId?: string;
    /** Version the prompt text came from, e.g. the project pin. */
    promptTemplateVersion?: number;
    /** Slot values used to fill the template. */
    promptVariables?: Record<string, string>;
    providerSlugs?: string[];
    inferenceIds?: string[];
    mustHaves?: MustHaves;
    teamId?: string;
    workloadProfile?: { scenario?: "low" | "base" | "high" };
    inlineScenario?: {
      name: string;
      scenario: {
        requestsPerPeriod: number;
        requestPeriod: "day" | "month";
        inputTokensPerRequest: number;
        outputTokensPerRequest: number;
        daysPerMonth: number;
      };
    };
  },
): Promise<QuickCompareRecord> {
  const res = await fetch(`/api/orgs/${orgId}/quick-compare`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: QuickCompareRecord;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error ?? "Failed to start match");
  }
  if (!data.trial) throw new Error("Match was not returned");
  return data.trial;
}

export async function rerunQuickCompare(
  orgId: string,
  trialId: string,
  /** attachmentFileIds: a list replaces the files, null removes them, omitted keeps them. */
  input: { prompt: string; inferenceIds?: string[]; attachmentFileIds?: string[] | null },
): Promise<QuickCompareRecord> {
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/${trialId}/rerun`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: QuickCompareRecord;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to run match");
  }
  return data.trial;
}

export async function fetchQuickCompare(orgId: string, trialId: string): Promise<QuickCompareRecord> {
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/${trialId}`);
  const data = (await res.json().catch(() => ({}))) as {
    trial?: QuickCompareRecord;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to load match");
  }
  return data.trial;
}

async function postQuickCompareLifecycle(
  orgId: string,
  trialId: string,
  action: "archive" | "restore" | "delete",
): Promise<QuickCompareRecord | null> {
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/${trialId}/lifecycle`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: QuickCompareRecord;
    deleted?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error ?? "Failed to update match");
  }
  return data.trial ?? null;
}

export async function setQuickCompareArchived(
  orgId: string,
  trialId: string,
  archived: boolean,
): Promise<QuickCompareRecord> {
  const trial = await postQuickCompareLifecycle(
    orgId,
    trialId,
    archived ? "archive" : "restore",
  );
  if (!trial) throw new Error("Match was not returned");
  return trial;
}

export async function deleteQuickCompare(orgId: string, trialId: string): Promise<void> {
  await postQuickCompareLifecycle(orgId, trialId, "delete");
}

export async function cancelQuickCompare(orgId: string, trialId: string): Promise<QuickCompareRecord> {
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/${trialId}`, { method: "DELETE" });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: QuickCompareRecord;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to cancel match");
  }
  return data.trial;
}

export async function setQuickCompareWinner(
  orgId: string,
  trialId: string,
  inferenceId: string,
  choice: { name: string; note?: string },
  benchmarkId?: string,
  runId?: string,
): Promise<{
  trial: QuickCompareRecord;
  shortlistStatus: string;
  benchmarkId: string | null;
  winnerModelId: string | null;
}> {
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/${trialId}/winner`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ inferenceId, name: choice.name, note: choice.note, benchmarkId, runId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: QuickCompareRecord;
    shortlistStatus?: string;
    benchmarkId?: string | null;
    winnerModelId?: string | null;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Could not save the model choice");
  }
  return {
    trial: data.trial,
    shortlistStatus: data.shortlistStatus ?? "winner_recorded",
    benchmarkId: data.benchmarkId ?? null,
    winnerModelId: data.winnerModelId ?? null,
  };
}

/** Keeps a model as a finalist, or drops it. */
export async function setQuickCompareFinalist(
  orgId: string,
  trialId: string,
  inferenceId: string,
  finalist: boolean,
): Promise<QuickCompareRecord> {
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/${trialId}/finalist`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ inferenceId, finalist }),
  });
  const data = (await res.json().catch(() => ({}))) as { trial?: QuickCompareRecord; error?: string };
  if (!res.ok || !data.trial) throw new Error(data.error ?? "Could not save the finalist");
  return data.trial;
}

/** Null in a field is no limit. */
export async function setQuickCompareMustHaves(orgId: string, trialId: string, mustHaves: MustHaves): Promise<QuickCompareRecord> {
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/${trialId}/must-haves`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(mustHaves),
  });
  const data = (await res.json().catch(() => ({}))) as { trial?: QuickCompareRecord; error?: string };
  if (!res.ok || !data.trial) throw new Error(data.error ?? "Could not save the must-haves");
  return data.trial;
}

export async function addQuickCompareJudgment(
  orgId: string,
  trialId: string,
  input: {
    leftInferenceId: string;
    rightInferenceId: string;
    preference: "left" | "right" | "tie" | "both_poor";
    stars?: { left?: 1 | 2 | 3 | 4 | 5; right?: 1 | 2 | 3 | 4 | 5 };
    rater?: "user" | "llm_judge";
  },
): Promise<QuickCompareRecord> {
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/${trialId}/judgments`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: QuickCompareRecord;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to save judgment");
  }
  return data.trial;
}

export interface QuickComparePreviewModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  rank: number;
  finalScore: number;
}

/** Active models in one category, best rated first. The composer suggests its first models from it. */
export async function fetchQuickComparePreview(
  orgId: string,
  categoryId: string,
  topN?: number,
): Promise<{ models: QuickComparePreviewModel[]; warning: string | null; topN: number }> {
  const params = new URLSearchParams({ category: categoryId });
  if (topN) params.set("topN", String(topN));
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/preview?${params}`);
  const data = (await res.json().catch(() => ({}))) as {
    models?: QuickComparePreviewModel[];
    warning?: string | null;
    topN?: number;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error ?? "Failed to preview models");
  }
  return {
    models: data.models ?? [],
    warning: data.warning ?? null,
    topN: data.topN ?? 10,
  };
}

export async function fetchQuickCompareEstimateByCount(
  orgId: string,
  modelCount: number,
): Promise<{ modelCount: number; creditsEstimated: number; balance: number; sufficient: boolean }> {
  const params = new URLSearchParams({ count: String(modelCount) });
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/estimate?${params}`);
  const data = (await res.json().catch(() => ({}))) as {
    modelCount?: number;
    creditsEstimated?: number;
    balance?: number;
    sufficient?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error ?? "Failed to estimate credits");
  }
  return {
    modelCount: data.modelCount ?? 0,
    creditsEstimated: data.creditsEstimated ?? 0,
    balance: data.balance ?? 0,
    sufficient: data.sufficient ?? false,
  };
}

export async function fetchQuickCompareEstimate(
  orgId: string,
  categoryId: string,
  providers?: string[],
): Promise<{ modelCount: number; creditsEstimated: number; balance: number; sufficient: boolean }> {
  const params = new URLSearchParams({ category: categoryId });
  for (const p of providers ?? []) params.append("provider", p);
  const res = await fetch(`/api/orgs/${orgId}/quick-compare/estimate?${params}`);
  const data = (await res.json().catch(() => ({}))) as {
    modelCount?: number;
    creditsEstimated?: number;
    balance?: number;
    sufficient?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error ?? "Failed to estimate credits");
  }
  return {
    modelCount: data.modelCount ?? 0,
    creditsEstimated: data.creditsEstimated ?? 0,
    balance: data.balance ?? 0,
    sufficient: data.sufficient ?? false,
  };
}

export async function listProjectBenchmarksForShortlist(
  orgId: string,
  projectId: string,
): Promise<Array<{ _id: string; name: string; status: string }>> {
  const res = await fetch(
    `/api/orgs/${orgId}/benchmarks?projectId=${encodeURIComponent(projectId)}&includeRuns=true`,
  );
  if (!res.ok) return [];
  const data = (await res.json()) as { benchmarks?: Array<{ _id: string; name: string; status: string }> };
  return data.benchmarks ?? [];
}
