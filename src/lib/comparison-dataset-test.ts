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
	/** `score` as a number; higher is better. */
	value: number | null;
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
	/** Cases each model answered; null when the record doesn't say. */
	cases: number | null;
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

/** A run counts one unit for each model, case and repeat. */
export function casesPerModel(run: ProjectBenchmarkRun | null, repeats = 1): number | null {
	const models = run?.modelSnapshots?.length ?? 0;
	const cases = (run?.progress?.total ?? 0) / (models * Math.max(1, repeats));
	return models > 0 && cases > 0 && Number.isInteger(cases) ? cases : null;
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
				rows: results.map((result) => {
					const value = scored.some((metric) => typeof result.scores[metric] === "number") ? rankingQuality(result.scores) : null;
					return {
						modelId: result.modelId,
						name: run?.modelSnapshots?.find((model) => model.modelId === result.modelId)?.displayName ?? "Model no longer listed",
						rank: result.rank,
						score: value === null ? null : formatScore(value),
						value,
					};
				}),
				cases: casesPerModel(run, record.defaultConfig?.runsPerSample),
			};
		})
		.reverse();
}

export interface DatasetScore {
	/** Higher is better. */
	value: number;
	text: string;
	cases: number | null;
	testId: string;
	runId: string;
}

export interface DatasetScores {
	/** What the scores measure. */
	label: string;
	byModel: ReadonlyMap<string, DatasetScore>;
	/** The model with the highest score, when it is alone there and was measured against another. */
	best: { displayName: string; score: DatasetScore } | null;
	/** Models tested but not among these answers, such as a finalist from an earlier run. */
	others: number;
}

/**
 * A score for each model from the comparison's dataset tests, to stand beside its votes. Scores are
 * only comparable when the dataset, its version, the prompt and the measure are the same, so the
 * newest finished test decides those, and earlier tests that match it fill in the models it left out.
 */
export function datasetScores(
	tests: readonly ComparisonTest[],
	models: readonly { inferenceId: string; displayName: string }[],
	/** A registry model's inference id, by its catalog id; tests name models by catalog id. */
	inferenceIds: ReadonlyMap<string, string> = new Map(),
): DatasetScores | null {
	const finished = tests.filter((test) => test.state === "completed" && test.rows.some((row) => row.value !== null));
	const newest = finished[0];
	if (!newest?.scoreLabel) return null;
	const measure = (test: ComparisonTest) => JSON.stringify([
		test.datasetId, test.datasetVersion, test.scoreLabel, test.run?.promptSnapshot?.templateId, test.run?.promptSnapshot?.version,
	]);
	const byModel = new Map<string, DatasetScore>();
	const others = new Set<string>();
	for (const test of finished.filter((item) => measure(item) === measure(newest))) {
		for (const row of test.rows) {
			if (row.value === null || row.score === null) continue;
			const id = inferenceIds.get(row.modelId);
			const model = models.find((item) => item.inferenceId === id) ?? models.find((item) => item.displayName === row.name);
			if (!model) others.add(row.modelId);
			else if (!byModel.has(model.inferenceId)) {
				byModel.set(model.inferenceId, { value: row.value, text: row.score, cases: test.cases, testId: test.id, runId: test.run!._id });
			}
		}
	}
	const sorted = [...byModel].sort(([, a], [, b]) => b.value - a.value);
	const top = sorted[0];
	const alone = top && sorted[1] && top[1].value > sorted[1][1].value;
	return {
		label: newest.scoreLabel,
		byModel,
		best: alone ? { displayName: models.find((item) => item.inferenceId === top[0])!.displayName, score: top[1] } : null,
		others: others.size,
	};
}

export function casesText(cases: number | null): string {
	return cases === null ? "" : `${cases.toLocaleString("en-US")} ${cases === 1 ? "case" : "cases"}`;
}
