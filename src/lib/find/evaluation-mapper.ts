import type { WorkspaceEvaluation } from "./types";

function stringifyArray(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value.map(String);
}

export function evaluationRecordToWorkspaceEvaluation(
	raw: Record<string, unknown>,
): WorkspaceEvaluation {
	const champion = raw.championSelection as Record<string, unknown> | undefined;
	const drift = raw.driftWatch as Record<string, unknown> | undefined;
	const canonical = raw.canonicalDataset as Record<string, unknown> | undefined;
	const progress = raw.progress as Record<string, unknown> | undefined;
	const summary = raw.summary as Record<string, unknown> | undefined;
	const recommendations = raw.recommendations as Record<string, unknown> | undefined;

	return {
		_id: String(raw._id),
		name: String(raw.name),
		description: raw.description ? String(raw.description) : undefined,
		scenarioId: raw.scenarioId ? String(raw.scenarioId) : undefined,
		status: String(raw.status ?? "draft"),
		shortlistedModelIds: stringifyArray(raw.shortlistedModelIds),
		modelIds: stringifyArray(raw.modelIds),
		datasetId: raw.datasetId ? String(raw.datasetId) : undefined,
		datasetVersion:
			typeof raw.datasetVersion === "number" ? raw.datasetVersion : undefined,
		progress:
			progress &&
			typeof progress.completed === "number" &&
			typeof progress.total === "number"
				? {
						completed: progress.completed,
						total: progress.total,
					}
				: undefined,
		summary:
			summary && Array.isArray(summary.modelResults)
				? {
						modelResults: summary.modelResults.map((result) => {
							const row = result as Record<string, unknown>;
							return {
								modelId: String(row.modelId),
								scores:
									row.scores && typeof row.scores === "object"
										? (row.scores as Record<string, number>)
										: {},
								rank: Number(row.rank ?? 0),
							};
						}),
					}
				: undefined,
		recommendations: recommendations
			? {
					selectedTier: recommendations.selectedTier
						? String(recommendations.selectedTier)
						: undefined,
					generatedAt: recommendations.generatedAt
						? String(recommendations.generatedAt)
						: undefined,
					recommendations: Array.isArray(recommendations.recommendations)
						? recommendations.recommendations
						: undefined,
				}
			: undefined,
		championSelection: champion
			? {
					modelId: String(champion.modelId),
					tier: String(champion.tier),
					acceptedAt: String(champion.acceptedAt),
				}
			: undefined,
		driftWatch: drift
			? {
					enabled: Boolean(drift.enabled),
					enabledAt: drift.enabledAt ? String(drift.enabledAt) : undefined,
					types: Array.isArray(drift.types) ? drift.types.map(String) : undefined,
				}
			: undefined,
		canonicalDataset: canonical
			? {
					datasetId: String(canonical.datasetId),
					datasetVersion: Number(canonical.datasetVersion),
				}
			: undefined,
		triggeredByDriftAlertId: raw.triggeredByDriftAlertId
			? String(raw.triggeredByDriftAlertId)
			: undefined,
		createdAt: String(raw.createdAt),
		updatedAt: String(raw.updatedAt),
	};
}
