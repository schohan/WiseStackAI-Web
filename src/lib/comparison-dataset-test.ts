/**
 * Testing a comparison's models on a dataset from its own page: which models are offered and ticked,
 * whether its prompt can go with every case, and how its tests read. Kept out of the components so it can be tested.
 */
import type { ProjectBenchmark, ProjectBenchmarkRun } from "./find/types";
import { benchmarkMetricLabel } from "./features/benchmarks/ui/metric-labels";
import { rankingMetrics, rankingQuality } from "./features/benchmarks/workflows/runs/model-ranking";
import { templateSlots } from "./prompt-template-render";
import type { QuickCompareRecord } from "./quick-compare-api";
import { successfulRunModels } from "./quick-compare-runs";

export interface TestCandidate {
	inferenceId: string;
	displayName: string;
	finalist: boolean;
}

/** Finalists first (also ones kept from an earlier run), then the other models that answered in the current run. */
export function testCandidates(trial: QuickCompareRecord): TestCandidate[] {
	const answered = successfulRunModels(trial);
	const known = new Map([...(trial.runs ?? []).flatMap((run) => run.models), ...trial.models].map((model) => [model.inferenceId, model.displayName]));
	const finalists = (trial.finalistInferenceIds ?? []).filter((id) => known.has(id));
	return [
		...finalists.map((id) => ({ inferenceId: id, displayName: known.get(id) ?? id, finalist: true })),
		...answered
			.filter((model) => !finalists.includes(model.inferenceId))
			.map((model) => ({ inferenceId: model.inferenceId, displayName: model.displayName, finalist: false })),
	];
}

/** Every finalist; with none, the chosen model, else the one ahead in the votes. */
export function startingTicks(candidates: readonly TestCandidate[], fallback: { chosenId?: string | null; leaderId?: string | null }): string[] {
	const finalists = candidates.filter((model) => model.finalist).map((model) => model.inferenceId);
	if (finalists.length > 0) return finalists;
	const start = [fallback.chosenId, fallback.leaderId].find((id) => id && candidates.some((model) => model.inferenceId === id));
	return start ? [start] : [];
}

/** The saved prompt version the comparison sent, when it was sent as saved. */
export function savedPromptOf(trial: QuickCompareRecord): { templateId: string; version: number } | null {
	if (!trial.promptTemplateId || trial.promptTemplateEdited) return null;
	return { templateId: trial.promptTemplateId, version: trial.promptTemplateVersion ?? 1 };
}

/** Without a blank to fill, a prompt would send every case the same text. */
export function promptTakesCases(body: string): boolean {
	return templateSlots(body).length > 0;
}

export function datasetTestName(comparison: string, dataset: string): string {
	const tail = `: ${dataset.trim()}`;
	const name = `${comparison.trim().slice(0, Math.max(20, 120 - tail.length))}${tail}`;
	return name.slice(0, 120);
}

/** "Scored on Relevance and Faithfulness. Claude Opus 5.5 is the judge." */
export function scoringSentence(metrics: readonly string[], judgeName: string | null): string {
	if (metrics.length === 0) return "No scores chosen yet.";
	const names = new Intl.ListFormat("en").format(metrics.map(benchmarkMetricLabel));
	return `Scored on ${names}.${judgeName ? ` ${judgeName} is the judge.` : ""}`;
}

export interface TestResultRow {
	modelId: string;
	name: string;
	rank: number;
	/** Null when the model has no score that can rank. */
	score: string | null;
}

export interface ComparisonTest {
	id: string;
	/** "Dataset test 2", in the order they were made. */
	label: string;
	datasetId?: string;
	datasetVersion?: number;
	/** The latest run; null while it is only set up. */
	run: ProjectBenchmarkRun | null;
	state: "draft" | "running" | "completed" | "failed" | "cancelled";
	/** What `score` measures. */
	scoreLabel: string | null;
	rows: TestResultRow[];
}

function formatScore(value: number): string {
	return value <= 1 ? `${(value * 100).toFixed(1)}%` : value.toFixed(2);
}

function testState(run: ProjectBenchmarkRun | null): ComparisonTest["state"] {
	if (!run) return "draft";
	if (run.status === "queued" || run.status === "running") return "running";
	if (run.status === "completed" || run.status === "cancelled") return run.status;
	return "failed";
}

/** The dataset tests started from this comparison, newest first. */
export function comparisonTests(benchmarks: readonly ProjectBenchmark[], comparisonId: string): ComparisonTest[] {
	return benchmarks
		.filter((record) => record.kind !== "decision" && record.kind !== "run" && !record.archivedAt && String(record.sourceMatch?.matchId ?? "") === comparisonId)
		.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
		.map((record, index): ComparisonTest => {
			const run = [...(record.runs ?? [])].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] ?? null;
			const results = run?.status === "completed" ? [...(run.summary?.modelResults ?? [])].sort((a, b) => a.rank - b.rank) : [];
			const scored = rankingMetrics([...new Set(results.flatMap((result) => Object.keys(result.scores)))].filter((metric) => !metric.startsWith("field:")));
			return {
				id: record._id,
				label: `Dataset test ${index + 1}`,
				datasetId: run?.datasetId ?? record.datasetId,
				datasetVersion: run?.datasetVersion ?? record.datasetVersion,
				run,
				state: testState(run),
				scoreLabel: scored.length === 0 ? null : scored.length === 1 ? benchmarkMetricLabel(scored[0]!) : `Average of ${new Intl.ListFormat("en").format(scored.map(benchmarkMetricLabel))}`,
				rows: results.map((result) => ({
					modelId: result.modelId,
					name: run?.modelSnapshots?.find((model) => model.modelId === result.modelId)?.displayName ?? "Model no longer listed",
					rank: result.rank,
					score: scored.some((metric) => typeof result.scores[metric] === "number") ? formatScore(rankingQuality(result.scores)) : null,
				})),
			};
		})
		.reverse();
}
