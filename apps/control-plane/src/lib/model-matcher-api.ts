import type { ProviderUsage } from "./provider-usage";

export interface ModelMatcherSnapshotModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  rank: number;
  finalScore: number;
}

export interface ModelMatcherOutput {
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

export interface ModelMatcherJudgment {
  id: string;
  leftInferenceId: string;
  rightInferenceId: string;
  preference: "left" | "right" | "tie" | "both_poor";
  stars?: { left?: 1 | 2 | 3 | 4 | 5; right?: 1 | 2 | 3 | 4 | 5 };
  rater: "user" | "llm_judge";
  createdAt: string;
  createdBy?: string;
}

export interface ModelMatcherRun {
  id: string;
  prompt: string;
  models: ModelMatcherSnapshotModel[];
  outputs: ModelMatcherOutput[];
  status: string;
  runner?: "mock" | "live";
  errorMessage?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
}

export interface ModelMatcherRecord {
  _id: string;
  presetId: string;
  categoryId: string;
  name?: string;
  prompt: string;
  context?: string;
  promptTemplateId?: string;
  promptProvenance?: string | null;
  currentRunId?: string;
  runs?: ModelMatcherRun[];
  models: ModelMatcherSnapshotModel[];
  runner?: "mock" | "live";
  outputs: ModelMatcherOutput[];
  planningScenario?: {
    name: string;
    source: "workload_profile" | "inline";
  };
  judgments?: ModelMatcherJudgment[];
  status: string;
  archivedAt?: string;
  progress: { completed: number; total: number };
  winnerInferenceId?: string;
  winnerRunId?: string;
  winnerModelId?: string;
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

export interface ModelMatcherAccess {
  enabled: boolean;
  canRead: boolean;
  canRun: boolean;
}

export async function fetchModelMatcherAccess(orgId: string): Promise<ModelMatcherAccess> {
  const res = await fetch(`/api/orgs/${orgId}/model-matcher/access`);
  if (!res.ok) return { enabled: false, canRead: false, canRun: false };
  return (await res.json()) as ModelMatcherAccess;
}

export async function listWorkspaceModelMatchers(
  orgId: string,
  workspaceId: string,
  options?: { archived?: boolean },
): Promise<ModelMatcherRecord[]> {
  const params = new URLSearchParams({ presetId: workspaceId });
  if (options?.archived) params.set("archived", "true");
  const res = await fetch(`/api/orgs/${orgId}/model-matcher?${params}`);
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as Record<string, string>;
    throw new Error(data.error ?? "Failed to load matches");
  }
  const data = (await res.json()) as { trials: ModelMatcherRecord[] };
  return data.trials ?? [];
}

export async function createModelMatcher(
  orgId: string,
  input: {
    presetId: string;
    categoryId: string;
    name?: string;
    prompt: string;
    context?: string;
    promptTemplateId?: string;
    providerSlugs?: string[];
    inferenceIds?: string[];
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
): Promise<ModelMatcherRecord> {
  const res = await fetch(`/api/orgs/${orgId}/model-matcher`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: ModelMatcherRecord;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error ?? "Failed to start match");
  }
  if (!data.trial) throw new Error("Match was not returned");
  return data.trial;
}

export async function rerunModelMatcher(
  orgId: string,
  trialId: string,
  input: { prompt: string; inferenceIds?: string[] },
): Promise<ModelMatcherRecord> {
  const res = await fetch(`/api/orgs/${orgId}/model-matcher/${trialId}/rerun`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: ModelMatcherRecord;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to run match");
  }
  return data.trial;
}

export async function fetchModelMatcher(orgId: string, trialId: string): Promise<ModelMatcherRecord> {
  const res = await fetch(`/api/orgs/${orgId}/model-matcher/${trialId}`);
  const data = (await res.json().catch(() => ({}))) as {
    trial?: ModelMatcherRecord;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to load match");
  }
  return data.trial;
}

async function postModelMatcherLifecycle(
  orgId: string,
  trialId: string,
  action: "archive" | "restore" | "delete",
): Promise<ModelMatcherRecord | null> {
  const res = await fetch(`/api/orgs/${orgId}/model-matcher/${trialId}/lifecycle`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: ModelMatcherRecord;
    deleted?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error ?? "Failed to update match");
  }
  return data.trial ?? null;
}

export async function setModelMatcherArchived(
  orgId: string,
  trialId: string,
  archived: boolean,
): Promise<ModelMatcherRecord> {
  const trial = await postModelMatcherLifecycle(
    orgId,
    trialId,
    archived ? "archive" : "restore",
  );
  if (!trial) throw new Error("Match was not returned");
  return trial;
}

export async function deleteModelMatcher(orgId: string, trialId: string): Promise<void> {
  await postModelMatcherLifecycle(orgId, trialId, "delete");
}

export async function cancelModelMatcher(orgId: string, trialId: string): Promise<ModelMatcherRecord> {
  const res = await fetch(`/api/orgs/${orgId}/model-matcher/${trialId}`, { method: "DELETE" });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: ModelMatcherRecord;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to cancel match");
  }
  return data.trial;
}

export async function setModelMatcherWinner(
  orgId: string,
  trialId: string,
  inferenceId: string,
  evaluationId?: string,
  runId?: string,
): Promise<{
  trial: ModelMatcherRecord;
  shortlistStatus: string;
  evaluationId: string | null;
  winnerModelId: string | null;
}> {
  const res = await fetch(`/api/orgs/${orgId}/model-matcher/${trialId}/winner`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ inferenceId, evaluationId, runId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: ModelMatcherRecord;
    shortlistStatus?: string;
    evaluationId?: string | null;
    winnerModelId?: string | null;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to set winner");
  }
  return {
    trial: data.trial,
    shortlistStatus: data.shortlistStatus ?? "winner_recorded",
    evaluationId: data.evaluationId ?? null,
    winnerModelId: data.winnerModelId ?? null,
  };
}

export async function addModelMatcherJudgment(
  orgId: string,
  trialId: string,
  input: {
    leftInferenceId: string;
    rightInferenceId: string;
    preference: "left" | "right" | "tie" | "both_poor";
    stars?: { left?: 1 | 2 | 3 | 4 | 5; right?: 1 | 2 | 3 | 4 | 5 };
    rater?: "user" | "llm_judge";
  },
): Promise<ModelMatcherRecord> {
  const res = await fetch(`/api/orgs/${orgId}/model-matcher/${trialId}/judgments`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: ModelMatcherRecord;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to save judgment");
  }
  return data.trial;
}

export interface ModelMatcherPreviewModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  rank: number;
  finalScore: number;
}

export async function fetchModelMatcherPreview(
  orgId: string,
  categoryId: string,
  providers?: string[],
): Promise<{ models: ModelMatcherPreviewModel[]; warning: string | null; topN: number }> {
  const params = new URLSearchParams({ category: categoryId });
  for (const p of providers ?? []) params.append("provider", p);
  const res = await fetch(`/api/orgs/${orgId}/model-matcher/preview?${params}`);
  const data = (await res.json().catch(() => ({}))) as {
    models?: ModelMatcherPreviewModel[];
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

export async function fetchModelMatcherEstimateByCount(
  orgId: string,
  modelCount: number,
): Promise<{ modelCount: number; creditsEstimated: number; balance: number; sufficient: boolean }> {
  const params = new URLSearchParams({ count: String(modelCount) });
  const res = await fetch(`/api/orgs/${orgId}/model-matcher/estimate?${params}`);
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

export async function fetchModelMatcherEstimate(
  orgId: string,
  categoryId: string,
  providers?: string[],
): Promise<{ modelCount: number; creditsEstimated: number; balance: number; sufficient: boolean }> {
  const params = new URLSearchParams({ category: categoryId });
  for (const p of providers ?? []) params.append("provider", p);
  const res = await fetch(`/api/orgs/${orgId}/model-matcher/estimate?${params}`);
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

export async function listWorkspaceEvaluationsForShortlist(
  orgId: string,
  workspaceId: string,
): Promise<Array<{ _id: string; name: string; status: string }>> {
  const res = await fetch(
    `/api/orgs/${orgId}/evaluations?presetId=${encodeURIComponent(workspaceId)}&includeRuns=true`,
  );
  if (!res.ok) return [];
  const data = (await res.json()) as { evaluations?: Array<{ _id: string; name: string; status: string }> };
  return data.evaluations ?? [];
}
