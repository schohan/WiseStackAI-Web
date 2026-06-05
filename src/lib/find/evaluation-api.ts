import { taskTypeForScenarioCategory } from "./scenario-task-type";
import { evaluationRecordToWorkspaceEvaluation } from "./evaluation-mapper";
import type { WorkspaceEvaluation } from "./types";

/** Fetch all evaluations for the active team and group by workspace id. */
export async function loadEvaluationsByWorkspace(
	orgId: string,
	teamId: string,
): Promise<Record<string, WorkspaceEvaluation[]>> {
	const res = await fetch(
		`/api/orgs/${orgId}/evaluations?teamId=${encodeURIComponent(teamId)}`,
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

export async function listWorkspaceEvaluations(
	orgId: string,
	workspaceId: string,
): Promise<WorkspaceEvaluation[]> {
	const res = await fetch(
		`/api/orgs/${orgId}/evaluations?presetId=${encodeURIComponent(workspaceId)}`,
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load evaluations");
	}
	const data = (await res.json()) as { evaluations: Record<string, unknown>[] };
	return (data.evaluations ?? []).map(evaluationRecordToWorkspaceEvaluation);
}

export async function createDraftEvaluation(
	orgId: string,
	input: {
		presetId: string;
		teamId: string;
		name: string;
		scenarioId: string;
		scenarioCategory?: string;
		description?: string;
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
			scenarioId: input.scenarioId,
			requirements: {
				taskType: taskTypeForScenarioCategory(input.scenarioCategory ?? "chat"),
			},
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
		throw new Error(data.error ?? "Failed to save champion model");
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
