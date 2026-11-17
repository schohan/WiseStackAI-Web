import type { WorkspaceEvaluation, WorkspaceEvaluationRun } from "./types";

function stringifyArray(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value.map(String);
}

function judgeFromConfig(value: unknown): { modelId: string; temperature?: number; seed?: number; promptTemplateId?: string } | undefined {
	if (!value || typeof value !== "object") return undefined;
	const judge = value as Record<string, unknown>;
	if (typeof judge.modelId !== "string" || !judge.modelId) return undefined;
	return {
		modelId: judge.modelId,
		...(typeof judge.temperature === "number" ? { temperature: judge.temperature } : {}),
		...(typeof judge.seed === "number" ? { seed: judge.seed } : {}),
		...(typeof judge.promptTemplateId === "string" ? { promptTemplateId: judge.promptTemplateId } : {}),
	};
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

export function evaluationRunRecordToWorkspaceRun(
	raw: Record<string, unknown>,
): WorkspaceEvaluationRun {
	return {
		_id: String(raw._id),
		status: String(raw.status ?? "queued"),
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
	const champion = raw.championSelection as Record<string, unknown> | undefined;
	const drift = raw.driftWatch as Record<string, unknown> | undefined;
	const canonical = raw.canonicalDataset as Record<string, unknown> | undefined;
	const recommendations = raw.recommendations as Record<string, unknown> | undefined;
	const defaultConfig = raw.defaultConfig as Record<string, unknown> | undefined;
	const runsRaw = raw.runs as Record<string, unknown>[] | undefined;

	return {
		_id: String(raw._id),
		name: String(raw.name),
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
						judge: judgeFromConfig(defaultConfig.judge),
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
		runs: runsRaw?.map(evaluationRunRecordToWorkspaceRun),
		creator: parseCreator(raw.creator),
		createdAt: String(raw.createdAt),
		updatedAt: String(raw.updatedAt),
	};
}
