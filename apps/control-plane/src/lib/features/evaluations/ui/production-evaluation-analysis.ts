export type OptionalTaskKind = "rag" | "structured" | "agent" | "generic";

export interface ProductionEvaluationResult {
	_id: string;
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

export interface CaseFilters {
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

export function resultTags(result: ProductionEvaluationResult): string[] {
	return stringList(result.tags ?? result.metadata.tags);
}

export function resultStatus(result: ProductionEvaluationResult): string {
	const status = result.status ?? result.metadata.status;
	if (typeof status === "string" && status.trim() && status !== "completed") return status;
	if (result.scores.routing_valid_output === 0) return "Invalid output";
	if (result.scores.routing_ticket_pass === 0) return "Failed routing checks";
	return "completed";
}

export function taskKindFor(result: ProductionEvaluationResult): OptionalTaskKind {
	const value = String(result.taskKind ?? result.metadata.taskKind ?? result.metadata.kind ?? "").toLowerCase();
	if (value.includes("rag") || result.metadata.contexts || result.metadata.citations) return "rag";
	if (value.includes("struct") || value.includes("json")) return "structured";
	if (value.includes("agent") || result.metadata.trajectory || result.metadata.steps) return "agent";
	return "generic";
}

export function scoreFor(result: ProductionEvaluationResult): number | null {
	const values = Object.values(result.scores).filter(Number.isFinite);
	return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
}

export function filterResults(
	results: ProductionEvaluationResult[],
	filters: CaseFilters,
): ProductionEvaluationResult[] {
	return results.filter((result) => {
		if (filters.modelId !== "all" && result.modelId !== filters.modelId) return false;
		if (filters.tag !== "all" && !resultTags(result).includes(filters.tag)) return false;
		if (filters.status !== "all" && resultStatus(result) !== filters.status) return false;
		const score = scoreFor(result);
		return filters.minScore == null || (score != null && score >= filters.minScore);
	});
}

export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
	return items.slice(Math.max(0, page) * pageSize, Math.max(0, page + 1) * pageSize);
}

export function groupResultsBySample<T extends ProductionEvaluationResult>(results: T[]) {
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

export function inputPreview(input: string): string {
	try {
		const parsed = JSON.parse(input);
		if (parsed && typeof parsed.text === "string" && Object.keys(parsed).length === 1) return parsed.text;
	} catch {
		// Plain text is already readable.
	}
	return input;
}

export function scoreStats(results: ProductionEvaluationResult[], metric: string): ScoreStats | null {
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
	results: ProductionEvaluationResult[],
	modelId: string,
	metric: string,
): ScoreStats | null {
	return scoreStats(results.filter((result) => result.modelId === modelId), metric);
}

/** Difference from the selected baseline; positive is better for ordinary metrics. */
export function regressionDelta(
	results: ProductionEvaluationResult[],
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
