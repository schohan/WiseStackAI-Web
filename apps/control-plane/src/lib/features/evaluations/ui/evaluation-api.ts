import {
	evaluationRecordToWorkspaceEvaluation,
	evaluationRunRecordToWorkspaceRun,
} from "./evaluation-mapper";
import type { WorkspaceEvaluation, WorkspaceEvaluationRun } from "../../../find/types";

/** Fetch all evaluations for the active team and group by workspace id. */
export async function loadEvaluationsByWorkspace(
	orgId: string,
	teamId: string,
): Promise<Record<string, WorkspaceEvaluation[]>> {
	const res = await fetch(
		`/api/orgs/${orgId}/evaluations?teamId=${encodeURIComponent(teamId)}&includeRuns=true`,
	);
	if (!res.ok) {
		return {};
	}
	const data = (await res.json()) as { evaluations: Record<string, unknown>[] };
	const grouped: Record<string, WorkspaceEvaluation[]> = {};
	for (const raw of data.evaluations ?? []) {
		const presetId = raw.presetId ? String(raw.presetId) : "";
		if (!presetId) continue;
		const ev = evaluationRecordToWorkspaceEvaluation(raw);
		(grouped[presetId] ??= []).push(ev);
	}
	return grouped;
}

export interface EvaluationsAccess {
	enabled: boolean;
	canRead: boolean;
	canRun: boolean;
}

export async function fetchEvaluationsAccess(orgId: string): Promise<EvaluationsAccess> {
	const res = await fetch(`/api/orgs/${orgId}/evaluations/access`);
	if (!res.ok) return { enabled: false, canRead: false, canRun: false };
	return (await res.json()) as EvaluationsAccess;
}

export async function listWorkspaceEvaluations(
	orgId: string,
	workspaceId: string,
	options?: { archived?: boolean },
): Promise<WorkspaceEvaluation[]> {
	const params = new URLSearchParams({
		presetId: workspaceId,
		includeRuns: "true",
	});
	if (options?.archived) params.set("archived", "true");
	const res = await fetch(`/api/orgs/${orgId}/evaluations?${params}`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		if (res.status === 403 && data.code === "FEATURE_DISABLED") return [];
		throw new Error(data.error ?? "Failed to load evaluations");
	}
	const data = (await res.json()) as { evaluations: Record<string, unknown>[] };
	return (data.evaluations ?? []).map(evaluationRecordToWorkspaceEvaluation);
}

export async function fetchEvaluationDefinition(
	orgId: string,
	definitionId: string,
): Promise<WorkspaceEvaluation> {
	const res = await fetch(`/api/orgs/${orgId}/evaluations/${definitionId}`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load evaluation");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return evaluationRecordToWorkspaceEvaluation(raw);
}

export async function listEvaluationRuns(
	orgId: string,
	definitionId: string,
): Promise<WorkspaceEvaluationRun[]> {
	const res = await fetch(
		`/api/orgs/${orgId}/evaluations/${definitionId}/runs`,
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load runs");
	}
	const data = (await res.json()) as { runs: Record<string, unknown>[] };
	return (data.runs ?? []).map(evaluationRunRecordToWorkspaceRun);
}

export async function createEvaluationRun(
	orgId: string,
	definitionId: string,
	input?: {
		trigger?: "initial" | "manual_rerun" | "drift";
		config?: {
			metrics: string[];
			runsPerSample?: number;
			inferenceSettings?: Record<string, unknown>;
			temperature?: number;
			seed?: number;
			concurrency?: number;
			budget?: { maxCostUsd?: number; maxTokens?: number };
			timeoutSeconds?: number;
			maxRetries?: number;
			parameters?: Record<string, unknown>;
			judge?: { modelId: string; temperature?: number; seed?: number; promptTemplateId?: string };
		};
	},
): Promise<WorkspaceEvaluationRun> {
	const res = await fetch(
		`/api/orgs/${orgId}/evaluations/${definitionId}/runs`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(input ?? {}),
		},
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to start evaluation run");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return evaluationRunRecordToWorkspaceRun(raw);
}

export async function createDraftEvaluation(
	orgId: string,
	input: {
		presetId: string;
		teamId: string;
		name: string;
		description?: string;
		sourceMatchId?: string;
	},
): Promise<WorkspaceEvaluation> {
	const res = await fetch(`/api/orgs/${orgId}/evaluations`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			presetId: input.presetId,
			teamId: input.teamId,
			name: input.name,
			description: input.description,
			sourceMatchId: input.sourceMatchId,
			draft: true,
			modelIds: [],
		}),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to create evaluation");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return evaluationRecordToWorkspaceEvaluation(raw);
}

export async function copyEvaluation(
	orgId: string,
	workspaceId: string,
	evaluationId: string,
	runId?: string,
): Promise<WorkspaceEvaluation> {
	const res = await fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}/lifecycle`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ action: "copy", workspaceId, runId }),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(data.error ?? "Could not copy this evaluation");
	}
	return evaluationRecordToWorkspaceEvaluation(await res.json());
}

async function postEvaluationLifecycle(
	orgId: string,
	evaluationId: string,
	action: "archive" | "restore" | "delete" | "discard",
): Promise<WorkspaceEvaluation | null> {
	const res = await fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}/lifecycle`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ action }),
	});
	const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
	if (!res.ok) {
		throw new Error(
			typeof data.error === "string" ? data.error : "Failed to update evaluation",
		);
	}
	if (action === "delete" || action === "discard") return null;
	return evaluationRecordToWorkspaceEvaluation(data);
}

export async function setEvaluationArchived(
	orgId: string,
	evaluationId: string,
	archived: boolean,
): Promise<WorkspaceEvaluation> {
	const evaluation = await postEvaluationLifecycle(
		orgId,
		evaluationId,
		archived ? "archive" : "restore",
	);
	if (!evaluation) throw new Error("Evaluation was not returned");
	return evaluation;
}

export async function deleteEvaluationDefinition(
	orgId: string,
	evaluationId: string,
): Promise<void> {
	await postEvaluationLifecycle(orgId, evaluationId, "delete");
}

/** Remove an evaluation that is still a draft and has never been run. */
export async function discardEvaluationDraft(
	orgId: string,
	evaluationId: string,
): Promise<void> {
	await postEvaluationLifecycle(orgId, evaluationId, "discard");
}

export async function updateEvaluationDraft(
	orgId: string,
	evaluationId: string,
	input: {
		name?: string;
		description?: string;
		scenarioId?: string;
		shortlistedModelIds?: string[];
		modelIds?: string[];
		datasetId?: string;
		datasetVersion?: number;
		defaultConfig?: {
			metrics: string[];
			runsPerSample?: number;
			inferenceSettings?: Record<string, unknown>;
			temperature?: number;
			seed?: number;
			concurrency?: number;
			budget?: { maxCostUsd?: number; maxTokens?: number };
			timeoutSeconds?: number;
			maxRetries?: number;
			parameters?: Record<string, unknown>;
			judge?: { modelId: string; temperature?: number; seed?: number; promptTemplateId?: string };
		};
	},
): Promise<WorkspaceEvaluation> {
	const res = await fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to update evaluation");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return evaluationRecordToWorkspaceEvaluation(raw);
}

export async function updateEvaluationModelSelection(
	orgId: string,
	evaluationId: string,
	modelIds: string[],
): Promise<WorkspaceEvaluation> {
	const res = await fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ shortlistedModelIds: modelIds, modelIds }),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to save model selection");
	}
	const raw = (await res.json()) as Record<string, unknown>;
	return evaluationRecordToWorkspaceEvaluation(raw);
}

export async function acceptEvaluationChampion(
	orgId: string,
	evaluationId: string,
	tier: string,
	reason?: string,
): Promise<void> {
	const res = await fetch(
		`/api/orgs/${orgId}/evaluations/${evaluationId}/accept-champion`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier, reason }),
		},
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to submit model for approval");
	}
}

export async function updateEvaluationDriftWatch(
	orgId: string,
	evaluationId: string,
	payload: { enabled: boolean; types?: string[] },
): Promise<WorkspaceEvaluation> {
	const res = await fetch(
		`/api/orgs/${orgId}/evaluations/${evaluationId}/drift-watch`,
		{
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload),
		},
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to update drift watch");
	}
	const data = (await res.json()) as { evaluation: Record<string, unknown> };
	return evaluationRecordToWorkspaceEvaluation(data.evaluation);
}

export async function cancelEvaluationRun(
	orgId: string,
	runId: string,
): Promise<void> {
	const res = await fetch(`/api/orgs/${orgId}/evaluations/${runId}`, {
		method: "DELETE",
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to cancel run");
	}
}
