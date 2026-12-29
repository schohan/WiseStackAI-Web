/** What a benchmark run is set to do, and the first thing that stops it. Pure. */
import type { CaseRunFacts } from "../workflows/runs/dataset-run-facts";
import type { BenchmarkConfig } from "../workflows/runs/benchmark.schema";
import type { RunControlId } from "../workflows/runs/run-controls";
import { benchmarkMetricLabel } from "./metric-labels";

export type RunConfigDraft = Omit<BenchmarkConfig, "metrics" | "judge">;
export type PromptChoice = { templateId: string; version: number } | null;

/** Everything a dataset test is set to, apart from its models. What is not chosen yet is left out. */
export interface DatasetTestSetup {
	scenarioId: string;
	dataset?: { id: string; name: string; version: number };
	promptChoice: PromptChoice;
	limits: { maxAvgLatencyMs: number | null; perRequestUsd: number | null };
	config?: BenchmarkConfig;
}

export interface LimitProblems {
	latency: string | null;
	perRequest: string | null;
}

/** Recommendation limits as typed. Empty means no limit. */
export function readLimits(latencyText: string, perRequestText: string): {
	maxAvgLatencyMs: number | null;
	perRequestUsd: number | null;
	problems: LimitProblems;
} {
	const read = (text: string) => {
		const trimmed = text.trim();
		if (!trimmed) return { value: null, valid: true };
		const value = Number(trimmed);
		return Number.isFinite(value) && value > 0 ? { value, valid: true } : { value: null, valid: false };
	};
	const latency = read(latencyText);
	const perRequest = read(perRequestText);
	return {
		maxAvgLatencyMs: latency.value,
		perRequestUsd: perRequest.value,
		problems: {
			latency: latency.valid ? null : "Enter milliseconds as a number above 0, or leave it empty.",
			perRequest: perRequest.valid ? null : "Enter dollars as a number above 0, or leave it empty.",
		},
	};
}

export interface RunBlocker {
	message: string;
	/** The id of the field that fixes it. */
	target?: string;
}

/** The first thing that stops the run, and where to fix it. */
export function runBlocker(input: {
	facts: CaseRunFacts | null;
	metrics: readonly string[];
	modelsWithoutImages: number;
	/** A chosen score needs a judge and there is no usable one. */
	judgeMissing: boolean;
	promptProblem: string | null;
	limitProblems: LimitProblems;
	controlProblems: Partial<Record<RunControlId, string>>;
}): RunBlocker | null {
	const { facts, metrics } = input;
	if (facts?.problem) return { message: facts.problem };
	if (metrics.length === 0) return { message: "Choose at least one score.", target: "run-scores" };
	const blocked = metrics.find((metric) => facts?.blockedMetrics[metric]);
	if (blocked) return { message: `${benchmarkMetricLabel(blocked)}: ${facts?.blockedMetrics[blocked]}`, target: "run-scores" };
	if (input.modelsWithoutImages > 0) return { message: "Remove the models that can't read this dataset's images.", target: "run-images" };
	if (input.judgeMissing) return { message: "Choose a judge model.", target: "run-judge" };
	if (input.promptProblem) return { message: "This run can't use the prompt yet.", target: "run-prompt" };
	if (input.limitProblems.latency) return { message: `Average latency: ${input.limitProblems.latency}`, target: "limit-latency" };
	if (input.limitProblems.perRequest) return { message: `Cost per request: ${input.limitProblems.perRequest}`, target: "limit-per-request" };
	const control = (Object.keys(input.controlProblems) as RunControlId[])[0];
	if (control) return { message: input.controlProblems[control] ?? "", target: `run-${control}` };
	return null;
}
