import type { WorkspaceEvaluation } from "./types";

export interface WorkspaceHomeDataset {
	_id: string;
	name: string;
	presetId?: string;
}

interface RecommendationLike {
	modelId?: string;
	modelName?: string;
	tier?: string;
}

/** Datasets this scenario actually uses: attached to the workspace or referenced by an evaluation. */
export function datasetsUsedByWorkspace(
	workspaceId: string,
	evaluations: WorkspaceEvaluation[],
	datasets: WorkspaceHomeDataset[],
): WorkspaceHomeDataset[] {
	const usedIds = new Set<string>();
	for (const evaluation of evaluations) {
		if (evaluation.datasetId) usedIds.add(evaluation.datasetId);
		if (evaluation.canonicalDataset?.datasetId) {
			usedIds.add(evaluation.canonicalDataset.datasetId);
		}
	}
	return datasets.filter(
		(dataset) => usedIds.has(dataset._id) || dataset.presetId === workspaceId,
	);
}

/** Most recently accepted champion in this workspace. */
export function latestChampion(
	evaluations: WorkspaceEvaluation[],
): WorkspaceEvaluation | null {
	const withChampion = evaluations.filter((evaluation) => evaluation.championSelection);
	if (withChampion.length === 0) return null;
	return [...withChampion].sort(
		(a, b) =>
			Date.parse(b.championSelection!.acceptedAt) -
			Date.parse(a.championSelection!.acceptedAt),
	)[0];
}

/** Model name from the saved recommendation, when the evaluation still has it. */
export function championModelLabel(evaluation: WorkspaceEvaluation): string | null {
	const modelId = evaluation.championSelection?.modelId;
	const recommendations = evaluation.recommendations?.recommendations;
	if (modelId && Array.isArray(recommendations)) {
		for (const entry of recommendations) {
			if (!entry || typeof entry !== "object") continue;
			const recommendation = entry as RecommendationLike;
			if (recommendation.modelId === modelId && recommendation.modelName) {
				return recommendation.modelName;
			}
		}
	}
	return null;
}

export function championTierLabel(tier: string | undefined): string {
	switch (tier) {
		case "performance":
			return "Performance";
		case "budget":
			return "Budget";
		case "balanced":
			return "Balanced";
		default:
			return tier?.trim() || "Chosen model";
	}
}
