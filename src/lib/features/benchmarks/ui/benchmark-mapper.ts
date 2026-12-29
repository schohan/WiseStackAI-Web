import { shownRecordName } from "../../../decision-name";
import { readBenchmarkJudgeConfig } from "../workflows/runs/benchmark.schema";
import type { ProjectBenchmark, ProjectBenchmarkRun, ProjectDecisionWithoutBenchmark } from "../../../find/types";

function stringifyArray(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value.map(String);
}


function parseCreator(
	raw: unknown,
): ProjectBenchmark["creator"] {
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

function mapWithoutBenchmark(raw: unknown): ProjectDecisionWithoutBenchmark | undefined {
	const value = raw as Record<string, unknown> | undefined;
	return value && typeof value.reason === "string" && value.quickCompareId
		? { reason: value.reason, quickCompareId: String(value.quickCompareId), modelName: String(value.modelName ?? "") }
		: undefined;
}

function mapApprovedModel(raw: unknown): ProjectBenchmark["approvedModel"] {
	const approvedModel = raw as Record<string, unknown> | undefined;
	if (!approvedModel?.modelId || !approvedModel.acceptedAt) return undefined;
	const prompt = approvedModel.prompt as Record<string, unknown> | undefined;
	return {
		modelId: String(approvedModel.modelId),
		tier: String(approvedModel.tier),
		acceptedAt: String(approvedModel.acceptedAt),
		...(approvedModel.approvedAt ? { approvedAt: String(approvedModel.approvedAt) } : {}),
		...(prompt?.templateId && typeof prompt.version === "number"
			? { prompt: { templateId: String(prompt.templateId), version: prompt.version } }
			: {}),
		...(mapWithoutBenchmark(approvedModel.withoutBenchmark) ? { withoutBenchmark: mapWithoutBenchmark(approvedModel.withoutBenchmark) } : {}),
		...(approvedModel.supersededAt ? { supersededAt: String(approvedModel.supersededAt) } : {}),
		...(mapReplacement(approvedModel.supersededBy) ? { supersededBy: mapReplacement(approvedModel.supersededBy) } : {}),
	};
}

function mapReplacement(raw: unknown): { benchmarkId: string; modelId: string } | undefined {
	const replacement = raw as Record<string, unknown> | undefined;
	if (!replacement?.benchmarkId || !replacement.modelId) return undefined;
	return { benchmarkId: String(replacement.benchmarkId), modelId: String(replacement.modelId) };
}

function mapPromptSnapshot(raw: unknown): ProjectBenchmarkRun["promptSnapshot"] {
	const snapshot = raw as Record<string, unknown> | undefined;
	if (!snapshot?.templateId || typeof snapshot.version !== "number") return undefined;
	return {
		templateId: String(snapshot.templateId),
		version: snapshot.version,
		name: typeof snapshot.name === "string" ? snapshot.name : "Prompt",
	};
}

/** Null means the benchmark sends no prompt. */
function mapPromptChoice(raw: unknown): ProjectBenchmark["promptChoice"] {
	const choice = raw as Record<string, unknown> | null | undefined;
	if (!choice?.templateId || typeof choice.version !== "number") return null;
	return { templateId: String(choice.templateId), version: choice.version };
}

const PROPOSAL_STATUSES = new Set(["proposed", "approved", "rejected", "changes_requested", "withdrawn"]);

export function mapRecommendation(raw: unknown): ProjectBenchmark["recommendation"] {
	const p = raw as Record<string, unknown> | undefined;
	if (!p?.modelId || !p.proposedAt || !PROPOSAL_STATUSES.has(String(p.status))) return undefined;
	return {
		modelId: String(p.modelId),
		tier: String(p.tier),
		status: String(p.status) as NonNullable<ProjectBenchmark["recommendation"]>["status"],
		proposedAt: String(p.proposedAt),
		proposedBy: String(p.proposedBy),
		...(p.reason ? { reason: String(p.reason) } : {}),
		...(p.reviewedAt ? { reviewedAt: String(p.reviewedAt) } : {}),
		...(p.reviewedBy ? { reviewedBy: String(p.reviewedBy) } : {}),
		...(p.reviewNote ? { reviewNote: String(p.reviewNote) } : {}),
		...(mapWithoutBenchmark(p.withoutBenchmark) ? { withoutBenchmark: mapWithoutBenchmark(p.withoutBenchmark) } : {}),
	};
}

export function benchmarkRunRecordToProjectRun(
	raw: Record<string, unknown>,
): ProjectBenchmarkRun {
	return {
		_id: String(raw._id),
		status: String(raw.status ?? "queued"),
		datasetId: raw.datasetId ? String(raw.datasetId) : undefined,
		datasetVersion: typeof raw.datasetVersion === "number" ? raw.datasetVersion : undefined,
		modelSnapshots: Array.isArray(raw.modelSnapshots)
			? raw.modelSnapshots.flatMap((snapshot) => snapshot?.modelId && typeof snapshot.displayName === "string" && snapshot.displayName.trim()
				? [{ modelId: String(snapshot.modelId), displayName: snapshot.displayName.trim() }] : [])
			: undefined,
		approvedModel: mapApprovedModel(raw.approvedModel),
		recommendation: mapRecommendation(raw.recommendation),
		promptSnapshot: mapPromptSnapshot(raw.promptSnapshot),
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

/** The watch on a benchmark's approved model: its own, or the one turned on from the approved run. */
function approvalWatch(raw: Record<string, unknown>, runs: Record<string, unknown>[] = []) {
	type Approved = { modelId?: unknown; supersededAt?: unknown } | undefined;
	const own = raw.driftWatch as Record<string, unknown> | undefined;
	const approved = raw.approvedModel as Approved;
	if (own?.enabled || !approved || approved.supersededAt) return own;
	const run = runs.find((entry) => {
		const copy = entry.approvedModel as Approved;
		return copy && !copy.supersededAt && String(copy.modelId) === String(approved.modelId)
			&& (entry.driftWatch as Record<string, unknown> | undefined)?.enabled;
	});
	return (run?.driftWatch as Record<string, unknown> | undefined) ?? own;
}

export function benchmarkRecordToProjectBenchmark(
	raw: Record<string, unknown>,
): ProjectBenchmark {
	const runsRaw = raw.runs as Record<string, unknown>[] | undefined;
	const drift = approvalWatch(raw, runsRaw);
	const canonical = raw.canonicalDataset as Record<string, unknown> | undefined;
	const recommendations = raw.recommendations as Record<string, unknown> | undefined;
	const defaultConfig = raw.defaultConfig as Record<string, unknown> | undefined;
	const copiedFrom = raw.copiedFrom as ProjectBenchmark["copiedFrom"];

	return {
		_id: String(raw._id),
		projectId: raw.projectId ? String(raw.projectId) : undefined,
		name: shownRecordName(String(raw.name)),
		sourceMatch: raw.sourceMatch as ProjectBenchmark["sourceMatch"],
		description: raw.description ? String(raw.description) : undefined,
		kind: raw.kind === "definition" || raw.kind === "run" || raw.kind === "decision" ? raw.kind : undefined,
		definitionId: raw.definitionId ? String(raw.definitionId) : undefined,
		scenarioId: raw.scenarioId ? String(raw.scenarioId) : undefined,
		requirements: readBenchmarkLimits(raw.requirements),
		status: String(raw.status ?? "draft"),
		shortlistedModelIds: stringifyArray(raw.shortlistedModelIds),
		modelIds: stringifyArray(raw.modelIds),
		datasetId: raw.datasetId ? String(raw.datasetId) : undefined,
		datasetVersion:
			typeof raw.datasetVersion === "number" ? raw.datasetVersion : undefined,
		...(copiedFrom?.benchmarkId && copiedFrom.name ? { copiedFrom } : {}),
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
						caseLimit: typeof defaultConfig.caseLimit === "number" ? defaultConfig.caseLimit : undefined,
						parameters:
							defaultConfig.parameters && typeof defaultConfig.parameters === "object"
								? defaultConfig.parameters as Record<string, unknown>
								: undefined,
						judge: readBenchmarkJudgeConfig(defaultConfig.judge),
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
		approvedModel: mapApprovedModel(raw.approvedModel),
		recommendation: mapRecommendation(raw.recommendation),
		...(raw.promptChoice !== undefined ? { promptChoice: mapPromptChoice(raw.promptChoice) } : {}),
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
		runs: runsRaw?.map(benchmarkRunRecordToProjectRun),
		creator: parseCreator(raw.creator),
		createdAt: String(raw.createdAt),
		updatedAt: String(raw.updatedAt),
	};
}

function readBenchmarkLimits(raw: unknown): ProjectBenchmark["requirements"] {
	if (!raw || typeof raw !== "object") return undefined;
	const record = raw as Record<string, unknown>;
	const budget = (record.maxBudget ?? {}) as Record<string, unknown>;
	const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
	return {
		maxAvgLatencyMs: num(record.maxAvgLatencyMs),
		maxBudget: { perRequestUsd: num(budget.perRequestUsd), monthlyUsd: num(budget.monthlyUsd) },
	};
}
