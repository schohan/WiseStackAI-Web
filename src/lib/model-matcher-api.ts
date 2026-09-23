export interface TrialSnapshotModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  rank: number;
  finalScore: number;
}

export interface TrialOutput {
  inferenceId: string;
  text?: string;
  latencyMs?: number;
  tokenCount?: number;
  error?: string;
}

export interface TrialRecord {
  _id: string;
  presetId: string;
  categoryId: string;
  prompt: string;
  context?: string;
  models: TrialSnapshotModel[];
  outputs: TrialOutput[];
  status: string;
  progress: { completed: number; total: number };
  winnerInferenceId?: string;
  winnerModelId?: string;
  creditsEstimated: number;
  creditsCharged: number;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
}

export interface TrialAccess {
  enabled: boolean;
  canRead: boolean;
  canRun: boolean;
}

export async function fetchTrialAccess(orgId: string): Promise<TrialAccess> {
  const res = await fetch(`/api/orgs/${orgId}/trials/access`);
  if (!res.ok) return { enabled: false, canRead: false, canRun: false };
  return (await res.json()) as TrialAccess;
}

export async function listWorkspaceTrials(
  orgId: string,
  workspaceId: string,
): Promise<TrialRecord[]> {
  const res = await fetch(
    `/api/orgs/${orgId}/trials?presetId=${encodeURIComponent(workspaceId)}`,
  );
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as Record<string, string>;
    throw new Error(data.error ?? "Failed to load trials");
  }
  const data = (await res.json()) as { trials: TrialRecord[] };
  return data.trials ?? [];
}

export async function createTrial(
  orgId: string,
  input: {
    presetId: string;
    categoryId: string;
    prompt: string;
    context?: string;
    providerSlugs?: string[];
    teamId?: string;
  },
): Promise<TrialRecord> {
  const res = await fetch(`/api/orgs/${orgId}/trials`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: TrialRecord;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error ?? "Failed to start trial");
  }
  if (!data.trial) throw new Error("Trial was not returned");
  return data.trial;
}

export async function fetchTrial(orgId: string, trialId: string): Promise<TrialRecord> {
  const res = await fetch(`/api/orgs/${orgId}/trials/${trialId}`);
  const data = (await res.json().catch(() => ({}))) as {
    trial?: TrialRecord;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to load trial");
  }
  return data.trial;
}

export async function cancelTrial(orgId: string, trialId: string): Promise<TrialRecord> {
  const res = await fetch(`/api/orgs/${orgId}/trials/${trialId}`, { method: "DELETE" });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: TrialRecord;
    error?: string;
  };
  if (!res.ok || !data.trial) {
    throw new Error(data.error ?? "Failed to cancel trial");
  }
  return data.trial;
}

export async function setTrialWinner(
  orgId: string,
  trialId: string,
  inferenceId: string,
  evaluationId?: string,
): Promise<{
  trial: TrialRecord;
  shortlistStatus: string;
  evaluationId: string | null;
  winnerModelId: string | null;
}> {
  const res = await fetch(`/api/orgs/${orgId}/trials/${trialId}/winner`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ inferenceId, evaluationId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    trial?: TrialRecord;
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

export interface TrialPreviewModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  rank: number;
  finalScore: number;
}

export async function fetchTrialPreview(
  orgId: string,
  categoryId: string,
  providers?: string[],
): Promise<{ models: TrialPreviewModel[]; warning: string | null; topN: number }> {
  const params = new URLSearchParams({ category: categoryId });
  for (const p of providers ?? []) params.append("provider", p);
  const res = await fetch(`/api/orgs/${orgId}/trials/preview?${params}`);
  const data = (await res.json().catch(() => ({}))) as {
    models?: TrialPreviewModel[];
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

export async function fetchTrialEstimate(
  orgId: string,
  categoryId: string,
  providers?: string[],
): Promise<{ modelCount: number; creditsEstimated: number; balance: number; sufficient: boolean }> {
  const params = new URLSearchParams({ category: categoryId });
  for (const p of providers ?? []) params.append("provider", p);
  const res = await fetch(`/api/orgs/${orgId}/trials/estimate?${params}`);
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
