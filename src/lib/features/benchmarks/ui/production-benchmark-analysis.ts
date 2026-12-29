export type OptionalTaskKind = "rag" | "structured" | "agent" | "generic";

export interface ProductionBenchmarkResult {
	_id: string;
	/** The dataset case this answers, when the run recorded it. */
	caseId?: string;
	modelId: string;
	sampleIndex: number;
	runIndex: number;
	input: string;
	expectedOutput: string;
	actualOutput: string;
	scores: Record<string, number>;
	metadata: Record<string, unknown>;
	/** Newer evaluators may add any of these without changing the base result contract. */
	tags?: string[];
	status?: string;
	taskKind?: string;
	evaluatorEvidence?: unknown;
}

/** Which records the Records list shows. */
export type RecordView = "all" | "low" | "failed";

export interface CaseFilters {
	show?: RecordView;
	/** With `show: "low"`: only examples with an answer low on this score. */
	lowMetric?: string | null;
	modelId: string;
	tag: string;
	status: string;
	minScore: number | null;
}

export interface ScoreStats {
	mean: number;
	standardDeviation: number;
	confidence95: number;
	count: number;
}

function stringList(value: unknown): string[] {
	return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function resultTags(result: ProductionBenchmarkResult): string[] {
	return stringList(result.tags ?? result.metadata.tags);
}

export function resultStatus(result: ProductionBenchmarkResult): string {
	const status = result.status ?? result.metadata.status;
	if (typeof status === "string" && status.trim() && status !== "completed") return status;
	if (result.scores.routing_valid_output === 0) return "Invalid output";
	if (result.scores.routing_ticket_pass === 0) return "Failed routing checks";
	return "completed";
}

export function taskKindFor(result: ProductionBenchmarkResult): OptionalTaskKind {
	const value = String(result.taskKind ?? result.metadata.taskKind ?? result.metadata.kind ?? "").toLowerCase();
	if (value.includes("rag") || result.metadata.contexts || result.metadata.citations) return "rag";
	if (value.includes("struct") || value.includes("json")) return "structured";
	if (value.includes("agent") || result.metadata.trajectory || result.metadata.steps) return "agent";
	return "generic";
}

/** A score where higher is better: a hallucination rate counts against the model. */
export function effectiveScore(metric: string, value: number): number {
	return metric === "hallucinationRate" ? 1 - value : value;
}

/** The score is under the pass mark (whole percent, see `src/lib/pass-mark.ts`), so it is marked low. */
export function isLowScore(metric: string, value: number, passMark: number): boolean {
	// Rounded, so 1 - 0.07 counts as 93%.
	return Number.isFinite(value) && Math.round(effectiveScore(metric, value) * 1e6) < passMark * 1e4;
}

/** The record failed: the call errored or its output could not be scored. */
export function isFailedResult(result: ProductionBenchmarkResult): boolean {
	return resultStatus(result) !== "completed";
}

/** Any of the record's scores is under the pass mark. */
export function isLowScoreResult(result: ProductionBenchmarkResult, passMark: number): boolean {
	return Object.entries(result.scores).some(([metric, value]) => isLowScore(metric, value, passMark));
}

export interface PassedAnswers {
	passed: number;
	total: number;
	/** What the model's answers cost, shared over the ones that passed. Null when a cost is unknown or none passed. */
	costUsd: number | null;
}

/** Answers that were scored with nothing low, and the cost of getting one. Every answer is paid for, passed or not. */
export function passedAnswers(results: readonly ProductionBenchmarkResult[], modelId: string, passMark: number): PassedAnswers | null {
	const own = results.filter((result) => result.modelId === modelId);
	if (own.length === 0) return null;
	const passed = own.filter((result) => Object.values(result.scores).some(Number.isFinite) && !isFailedResult(result) && !isLowScoreResult(result, passMark)).length;
	const costs = own.map((result) => result.metadata.cost);
	const known = costs.every((cost): cost is number => typeof cost === "number" && Number.isFinite(cost));
	return { passed, total: own.length, costUsd: known && passed > 0 ? costs.reduce<number>((sum, cost) => sum + (cost as number), 0) / passed : null };
}

/** Mean of the record's scores, each counted so that higher is better. */
export function averageScore(result: ProductionBenchmarkResult): number | null {
	const values = Object.entries(result.scores)
		.filter(([, value]) => Number.isFinite(value))
		.map(([metric, value]) => effectiveScore(metric, value));
	return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
}

/** The answer's lowest score, counted so that higher is better. */
export function weakestScore(result: ProductionBenchmarkResult): { metric: string; value: number } | null {
	let weakest: { metric: string; value: number } | null = null;
	for (const [metric, raw] of Object.entries(result.scores)) {
		if (!Number.isFinite(raw)) continue;
		const value = effectiveScore(metric, raw);
		if (!weakest || value < weakest.value) weakest = { metric, value };
	}
	return weakest;
}

export interface ModelScoreChip {
	modelId: string;
	score: number | null;
	low: boolean;
	failed: boolean;
	/** For a low answer, the score that made it low (the lowest over attempts). */
	weakest: { metric: string; value: number } | null;
}

/** One summary per model for an example's row: its mean score over attempts, and whether any was low or failed. */
export function modelScoreChips(executions: ProductionBenchmarkResult[], passMark: number): ModelScoreChip[] {
	const byModel = new Map<string, ProductionBenchmarkResult[]>();
	for (const result of executions) {
		const list = byModel.get(result.modelId);
		if (list) list.push(result);
		else byModel.set(result.modelId, [result]);
	}
	return [...byModel].map(([modelId, list]) => {
		const scores = list.map(averageScore).filter((value): value is number => value != null);
		const low = list.some((result) => isLowScoreResult(result, passMark));
		const weakest = low
			? list
				.map(weakestScore)
				.filter((item): item is { metric: string; value: number } => item != null)
				.reduce((lowest, item) => (item.value < lowest.value ? item : lowest))
			: null;
		return {
			modelId,
			score: scores.length ? scores.reduce((total, value) => total + value, 0) / scores.length : null,
			low,
			failed: list.some(isFailedResult),
			weakest,
		};
	});
}

export type RecordOrder = "dataset" | "lowest";

/** Examples in dataset order, or with the lowest-scoring answer first (unscored last). */
export function sortSampleGroups<T extends ProductionBenchmarkResult>(
	groups: { sampleIndex: number; executions: T[] }[],
	order: RecordOrder,
): { sampleIndex: number; executions: T[] }[] {
	if (order === "dataset") return groups;
	const lowest = (executions: T[]) => {
		const scores = executions.map(averageScore).filter((value): value is number => value != null);
		return scores.length ? Math.min(...scores) : Number.POSITIVE_INFINITY;
	};
	return [...groups].sort((left, right) =>
		lowest(left.executions) - lowest(right.executions) || left.sampleIndex - right.sampleIndex);
}

/** A record status as people read it. */
export function statusLabel(status: string): string {
	return status ? status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " ") : status;
}

export function scoreFor(result: ProductionBenchmarkResult): number | null {
	const values = Object.values(result.scores).filter(Number.isFinite);
	return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
}

export function filterResults(
	results: ProductionBenchmarkResult[],
	filters: CaseFilters,
	passMark: number,
): ProductionBenchmarkResult[] {
	const kept = results.filter((result) => {
		if (filters.modelId !== "all" && result.modelId !== filters.modelId) return false;
		if (filters.tag !== "all" && !resultTags(result).includes(filters.tag)) return false;
		if (filters.status !== "all" && resultStatus(result) !== filters.status) return false;
		const score = scoreFor(result);
		return filters.minScore == null || (score != null && score >= filters.minScore);
	});
	if (!filters.show || filters.show === "all") return kept;
	// Low scores and Failed keep whole examples, so a weak answer is read beside the others.
	const matches = (result: ProductionBenchmarkResult) =>
		filters.show === "failed"
			? isFailedResult(result)
			: filters.lowMetric
				? isLowOn(result, filters.lowMetric, passMark)
				: isLowScoreResult(result, passMark);
	const samples = new Set(kept.filter(matches).map((result) => result.sampleIndex));
	return kept.filter((result) => samples.has(result.sampleIndex));
}

function isLowOn(result: ProductionBenchmarkResult, metric: string, passMark: number): boolean {
	const value = result.scores[metric];
	return value !== undefined && isLowScore(metric, value, passMark);
}

export interface LowScoreSummary {
	answers: number;
	examples: number;
	/** Scores answers were low on, most often first. */
	byMetric: { metric: string; count: number }[];
	/** Models with low answers, most first. */
	byModel: { modelId: string; count: number }[];
}

/** Where a run's low answers are: how many, on which scores, from which models. */
export function lowScoreSummary(results: ProductionBenchmarkResult[], passMark: number): LowScoreSummary {
	const low = results.filter((result) => isLowScoreResult(result, passMark));
	const metrics = new Map<string, number>();
	const models = new Map<string, number>();
	for (const result of low) {
		models.set(result.modelId, (models.get(result.modelId) ?? 0) + 1);
		for (const metric of Object.keys(result.scores)) {
			if (isLowOn(result, metric, passMark)) metrics.set(metric, (metrics.get(metric) ?? 0) + 1);
		}
	}
	const sorted = <K extends string>(map: Map<string, number>, key: K) =>
		[...map].sort(([, a], [, b]) => b - a).map(([id, count]) => ({ [key]: id, count }) as Record<K, string> & { count: number });
	return {
		answers: low.length,
		examples: new Set(low.map((result) => result.sampleIndex)).size,
		byMetric: sorted(metrics, "metric"),
		byModel: sorted(models, "modelId"),
	};
}

export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
	return items.slice(Math.max(0, page) * pageSize, Math.max(0, page + 1) * pageSize);
}

export function groupResultsBySample<T extends ProductionBenchmarkResult>(results: T[]) {
	const bySample = new Map<number, T[]>();
	for (const result of results) {
		const executions = bySample.get(result.sampleIndex);
		if (executions) executions.push(result);
		else bySample.set(result.sampleIndex, [result]);
	}
	return [...bySample.entries()]
		.sort(([left], [right]) => left - right)
		.map(([sampleIndex, executions]) => ({ sampleIndex, executions }));
}

/**
 * A dataset input as people read it. JSON with one text field (`text`, `prompt`, `input`, a
 * question…) shows that text; other JSON objects show one `key: value` line per field; anything
 * else is shown as it is.
 */
export function inputPreview(input: string): string {
	let parsed: unknown;
	try {
		parsed = JSON.parse(input);
	} catch {
		return input; // Plain text is already readable.
	}
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return input;
	const entries = Object.entries(parsed as Record<string, unknown>);
	if (entries.length === 1 && typeof entries[0]![1] === "string") return entries[0]![1] as string;
	if (entries.length === 0) return input;
	return entries
		.map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
		.join("\n");
}

export function scoreStats(results: ProductionBenchmarkResult[], metric: string): ScoreStats | null {
	const values = results
		.map((result) => result.scores[metric])
		.filter((value): value is number => Number.isFinite(value));
	if (!values.length) return null;
	const mean = values.reduce((total, value) => total + value, 0) / values.length;
	const variance = values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length;
	const standardDeviation = Math.sqrt(variance);
	return {
		mean,
		standardDeviation,
		confidence95: 1.96 * standardDeviation / Math.sqrt(values.length),
		count: values.length,
	};
}

export function modelMetricStats(
	results: ProductionBenchmarkResult[],
	modelId: string,
	metric: string,
): ScoreStats | null {
	return scoreStats(results.filter((result) => result.modelId === modelId), metric);
}

/** Difference from the selected baseline; positive is better for ordinary metrics. */
export function regressionDelta(
	results: ProductionBenchmarkResult[],
	modelId: string,
	baselineModelId: string,
	metric: string,
): number | null {
	if (!baselineModelId || modelId === baselineModelId) return null;
	const current = modelMetricStats(results, modelId, metric);
	const baseline = modelMetricStats(results, baselineModelId, metric);
	if (!current || !baseline) return null;
	const direction = metric === "hallucinationRate" ? -1 : 1;
	return (current.mean - baseline.mean) * direction;
}
