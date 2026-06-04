import type { WorkspaceEvaluation } from "./types";

export function evaluationRecordToWorkspaceEvaluation(
	raw: Record<string, unknown>,
): WorkspaceEvaluation {
	const champion = raw.championSelection as Record<string, unknown> | undefined;
	const drift = raw.driftWatch as Record<string, unknown> | undefined;
	const canonical = raw.canonicalDataset as Record<string, unknown> | undefined;

	return {
		_id: String(raw._id),
		name: String(raw.name),
		scenarioId: raw.scenarioId ? String(raw.scenarioId) : undefined,
		status: String(raw.status ?? "draft"),
		shortlistedModelIds: Array.isArray(raw.shortlistedModelIds)
			? raw.shortlistedModelIds.map(String)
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
		createdAt: String(raw.createdAt),
		updatedAt: String(raw.updatedAt),
	};
}
