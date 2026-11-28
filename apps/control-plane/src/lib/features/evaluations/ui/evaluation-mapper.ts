import { readEvaluationJudgeConfig } from "../workflows/runs/evaluation.schema";
import type { WorkspaceEvaluation, WorkspaceEvaluationRun } from "../../../find/types";

function stringifyArray(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value.map(String);
}


function parseCreator(
	raw: unknown,
): WorkspaceEvaluation["creator"] {
	if (!raw || typeof raw !== "object") return undefined;
	const record = raw as Record<string, unknown>;
	const name = typeof record.name === "string" ? record.name.trim() : "";
	const email = typeof record.email === "string" ? record.email.trim() : "";
	if (!name && !email) return undefined;
	return { name: name || null, email: email || null };
}

function mapProgress(raw: Record<string, unknown> | undefined) {
	if (
		raw &&
		typeof raw.completed === "number" &&
		typeof raw.total === "number"
	) {
		return { completed: raw.completed, total: raw.total };
	}
	return undefined;
}

function mapSummary(raw: Record<string, unknown> | undefined) {
	if (!raw || !Array.isArray(raw.modelResults)) return undefined;
	return {
		modelResults: raw.modelResults.map((result) => {
			const row = result as Record<string, unknown>;
			return {
				modelId: String(row.modelId),
				scores:
					row.scores && typeof row.scores === "object"
						? (row.scores as Record<string, number>)
						: {},
				rank: Number(row.rank ?? 0),
				...(row.selfJudged === true ? { selfJudged: true } : {}),
			};
		}),
	};
}

function mapChampion(raw: unknown): WorkspaceEvaluation["championSelection"] {
	const champion = raw as Record<string, unknown> | undefined;
	if (!champion?.modelId || !champion.acceptedAt) return undefined;
	return {
		modelId: String(champion.modelId),
		tier: String(champion.tier),
		acceptedAt: String(champion.acceptedAt),
	};
}

const PROPOSAL_STATUSES = new Set(["proposed", "approved", "rejected"]);

export function mapChampionProposal(raw: unknown): WorkspaceEvaluation["championProposal"] {
	const p = raw as Record<string, unknown> | undefined;
	if (!p?.modelId || !p.proposedAt || !PROPOSAL_STATUSES.has(String(p.status))) return undefined;
	return {
		modelId: String(p.modelId),
		tier: String(p.tier),
		status: String(p.status) as NonNullable<WorkspaceEvaluation["championProposal"]>["status"],
		proposedAt: String(p.proposedAt),
		proposedBy: String(p.proposedBy),
		...(p.reason ? { reason: String(p.reason) } : {}),
		...(p.reviewedAt ? { reviewedAt: String(p.reviewedAt) } : {}),
		...(p.reviewedBy ? { reviewedBy: String(p.reviewedBy) } : {}),
		...(p.reviewNote ? { reviewNote: String(p.reviewNote) } : {}),
	};
}

export function evaluationRunRecordToWorkspaceRun(
	raw: Record<string, unknown>,
): WorkspaceEvaluationRun {
	return {
		_id: String(raw._id),
		status: String(raw.status ?? "queued"),
		datasetId: raw.datasetId ? String(raw.datasetId) : undefined,
		datasetVersion: typeof raw.datasetVersion === "number" ? raw.datasetVersion : undefined,
		modelSnapshots: Array.isArray(raw.modelSnapshots)
			? raw.modelSnapshots.flatMap((snapshot) => snapshot?.modelId && typeof snapshot.displayName === "string" && snapshot.displayName.trim()
				? [{ modelId: String(snapshot.modelId), displayName: snapshot.displayName.trim() }] : [])
			: undefined,
		championSelection: mapChampion(raw.championSelection),
		errorMessage: raw.errorMessage ? String(raw.errorMessage) : undefined,
		runTrigger: raw.runTrigger ? String(raw.runTrigger) : undefined,
		progress: mapProgress(raw.progress as Record<string, unknown> | undefined),
		summary: mapSummary(raw.summary as Record<string, unknown> | undefined),
		startedAt: raw.startedAt ? String(raw.startedAt) : undefined,
		completedAt: raw.completedAt ? String(raw.completedAt) : undefined,
		triggeredByDriftAlertId: raw.triggeredByDriftAlertId
			? String(raw.triggeredByDriftAlertId)
			: undefined,
		createdAt: String(raw.createdAt),
		updatedAt: String(raw.updatedAt),
	};
}

export function evaluationRecordToWorkspaceEvaluation(
	raw: Record<string, unknown>,
): WorkspaceEvaluation {
	const drift = raw.driftWatch as Record<string, unknown> | undefined;
	const canonical = raw.canonicalDataset as Record<string, unknown> | undefined;
	const recommendations = raw.recommendations as Record<string, unknown> | undefined;
	const defaultConfig = raw.defaultConfig as Record<string, unknown> | undefined;
	const copiedFrom = raw.copiedFrom as WorkspaceEvaluation["copiedFrom"];
	const runsRaw = raw.runs as Record<string, unknown>[] | undefined;

	return {
		_id: String(raw._id),
		name: String(raw.name),
		sourceMatch: raw.sourceMatch as WorkspaceEvaluation["sourceMatch"],
		description: raw.description ? String(raw.description) : undefined,
		kind: raw.kind === "definition" || raw.kind === "run" ? raw.kind : undefined,
		definitionId: raw.definitionId ? String(raw.definitionId) : undefined,
		scenarioId: raw.scenarioId ? String(raw.scenarioId) : undefined,
		status: String(raw.status ?? "draft"),
		shortlistedModelIds: stringifyArray(raw.shortlistedModelIds),
		modelIds: stringifyArray(raw.modelIds),
		datasetId: raw.datasetId ? String(raw.datasetId) : undefined,
		datasetVersion:
			typeof raw.datasetVersion === "number" ? raw.datasetVersion : undefined,
		...(copiedFrom?.evaluationId && copiedFrom.name ? { copiedFrom } : {}),
		defaultConfig:
			defaultConfig && Array.isArray(defaultConfig.metrics)
				? {
						metrics: defaultConfig.metrics.map(String),
						runsPerSample:
							typeof defaultConfig.runsPerSample === "number"
								? defaultConfig.runsPerSample
								: 1,
						temperature:
							typeof defaultConfig.temperature === "number"
								? defaultConfig.temperature
								: undefined,
						seed: typeof defaultConfig.seed === "number" ? defaultConfig.seed : undefined,
						inferenceSettings: defaultConfig.inferenceSettings && typeof defaultConfig.inferenceSettings === "object"
							? defaultConfig.inferenceSettings as Record<string, unknown>
							: undefined,
						concurrency: typeof defaultConfig.concurrency === "number" ? defaultConfig.concurrency : undefined,
						budget:
							defaultConfig.budget && typeof defaultConfig.budget === "object"
								? {
										maxCostUsd: typeof (defaultConfig.budget as Record<string, unknown>).maxCostUsd === "number" ? (defaultConfig.budget as Record<string, number>).maxCostUsd : undefined,
										maxTokens: typeof (defaultConfig.budget as Record<string, unknown>).maxTokens === "number" ? (defaultConfig.budget as Record<string, number>).maxTokens : undefined,
									}
								: undefined,
						timeoutSeconds: typeof defaultConfig.timeoutSeconds === "number" ? defaultConfig.timeoutSeconds : undefined,
						maxRetries: typeof defaultConfig.maxRetries === "number" ? defaultConfig.maxRetries : undefined,
						parameters:
							defaultConfig.parameters && typeof defaultConfig.parameters === "object"
								? defaultConfig.parameters as Record<string, unknown>
								: undefined,
						judge: readEvaluationJudgeConfig(defaultConfig.judge),
					}
				: undefined,
		progress: mapProgress(raw.progress as Record<string, unknown> | undefined),
		summary: mapSummary(raw.summary as Record<string, unknown> | undefined),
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
		championSelection: mapChampion(raw.championSelection),
		championProposal: mapChampionProposal(raw.championProposal),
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
		runs: runsRaw?.map(evaluationRunRecordToWorkspaceRun),
		creator: parseCreator(raw.creator),
		createdAt: String(raw.createdAt),
		updatedAt: String(raw.updatedAt),
	};
}
