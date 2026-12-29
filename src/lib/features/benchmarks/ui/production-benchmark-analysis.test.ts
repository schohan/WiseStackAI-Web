import { describe, expect, it } from "vitest";
import {
	passedAnswers,
	filterResults,
	groupResultsBySample,
	isLowScoreResult,
	lowScoreSummary,
	modelScoreChips,
	sortSampleGroups,
	statusLabel,
	inputPreview,
	regressionDelta,
	scoreStats,
	taskKindFor,
	type ProductionBenchmarkResult,
} from "./production-benchmark-analysis";

const result = (overrides: Partial<ProductionBenchmarkResult>): ProductionBenchmarkResult => ({
	_id: "r1",
	modelId: "model-a",
	sampleIndex: 0,
	runIndex: 0,
	input: "input",
	expectedOutput: "expected",
	actualOutput: "actual",
	scores: { accuracy: 0.8 },
	metadata: {},
	...overrides,
});

describe("production benchmark analysis", () => {
	it("shows whole examples that have a low-scoring or failed answer", () => {
		const results = [
			result({ _id: "ok", sampleIndex: 0, scores: { accuracy: 0.9 } }),
			result({ _id: "low", sampleIndex: 1, scores: { accuracy: 0.9, answer_relevancy: 0.2 } }),
			result({ _id: "beside-low", sampleIndex: 1, modelId: "model-b", scores: { accuracy: 0.95, answer_relevancy: 0.9 } }),
			result({ _id: "hallucinating", sampleIndex: 2, scores: { hallucinationRate: 0.5 } }),
			result({ _id: "failed", sampleIndex: 3, status: "failed", scores: {} }),
		];
		const base = { modelId: "all", tag: "all", status: "all", minScore: null };
		expect(filterResults(results, { ...base, show: "low" }, 65).map((r) => r._id)).toEqual(["low", "beside-low", "hallucinating"]);
		expect(filterResults(results, { ...base, show: "low", lowMetric: "answer_relevancy" }, 65).map((r) => r._id)).toEqual(["low", "beside-low"]);
		expect(filterResults(results, { ...base, show: "low", modelId: "model-b" }, 65)).toEqual([]);
		expect(filterResults(results, { ...base, show: "failed" }, 65).map((r) => r._id)).toEqual(["failed"]);
		expect(filterResults(results, { ...base, show: "all" }, 65)).toHaveLength(5);
		expect(isLowScoreResult(result({ scores: { hallucinationRate: 0.1 } }), 65)).toBe(false);
	});

	it("follows the pass mark", () => {
		const answer = result({ modelId: "a", scores: { accuracy: 0.7 } });
		expect(isLowScoreResult(answer, 65)).toBe(false);
		expect(isLowScoreResult(answer, 70)).toBe(false);
		expect(isLowScoreResult(answer, 71)).toBe(true);
		expect(filterResults([answer], { modelId: "all", tag: "all", status: "all", minScore: null, show: "low" }, 80)).toHaveLength(1);
		expect(passedAnswers([answer], "a", 80)?.passed).toBe(0);
		// 1 - 0.07 is a hair under 0.93 in floating point.
		expect(isLowScoreResult(result({ scores: { hallucinationRate: 0.07 } }), 93)).toBe(false);
	});

	it("summarises where the low answers are", () => {
		const summary = lowScoreSummary([
			result({ sampleIndex: 0, modelId: "a", scores: { accuracy: 0.4, answer_relevancy: 0.1 } }),
			result({ sampleIndex: 0, modelId: "b", scores: { accuracy: 0.9, answer_relevancy: 0.2 } }),
			result({ sampleIndex: 1, modelId: "b", scores: { accuracy: 0.9, answer_relevancy: 0.3 } }),
			result({ sampleIndex: 2, modelId: "a", scores: { accuracy: 0.9, answer_relevancy: 0.9 } }),
		], 65);
		expect(summary).toEqual({
			answers: 3,
			examples: 2,
			byMetric: [{ metric: "answer_relevancy", count: 3 }, { metric: "accuracy", count: 1 }],
			byModel: [{ modelId: "b", count: 2 }, { modelId: "a", count: 1 }],
		});
	});

	it("summarises each model's answers to an example", () => {
		const chips = modelScoreChips([
			result({ _id: "a1", modelId: "a", scores: { accuracy: 0.8, answer_relevancy: 0.6 } }),
			result({ _id: "a2", modelId: "a", runIndex: 1, scores: { accuracy: 1, answer_relevancy: 1 } }),
			result({ _id: "b1", modelId: "b", status: "failed", scores: {} }),
		], 65);
		expect(chips).toEqual([
			{ modelId: "a", score: 0.85, low: true, failed: false, weakest: { metric: "answer_relevancy", value: 0.6 } },
			{ modelId: "b", score: null, low: false, failed: true, weakest: null },
		]);
	});

	it("sorts examples by their lowest answer, unscored last", () => {
		const groups = [
			{ sampleIndex: 0, executions: [result({ scores: { accuracy: 0.9 } })] },
			{ sampleIndex: 1, executions: [result({ scores: {} })] },
			{ sampleIndex: 2, executions: [result({ scores: { accuracy: 0.3 } }), result({ scores: { accuracy: 1 } })] },
		];
		expect(sortSampleGroups(groups, "lowest").map((g) => g.sampleIndex)).toEqual([2, 0, 1]);
		expect(sortSampleGroups(groups, "dataset")).toBe(groups);
	});

	it("labels statuses in words", () => {
		expect(statusLabel("completed")).toBe("Completed");
		expect(statusLabel("timed_out")).toBe("Timed out");
	});

	it("filters optional tags, statuses, and aggregate score without requiring them", () => {
		const results = [
			result({ tags: ["checkout"], status: "passed" }),
			result({ _id: "r2", modelId: "model-b", scores: { accuracy: 0.4 } }),
		];
		expect(filterResults(results, { modelId: "all", tag: "checkout", status: "passed", minScore: 0.7 }, 65)).toEqual([results[0]]);
		expect(filterResults(results, { modelId: "all", tag: "all", status: "completed", minScore: null }, 65)).toEqual([results[1]]);
	});

	it("identifies task renderers from optional evaluator fields", () => {
		expect(taskKindFor(result({ metadata: { contexts: [] } }))).toBe("rag");
		expect(taskKindFor(result({ taskKind: "structured-json" }))).toBe("structured");
		expect(taskKindFor(result({ metadata: { trajectory: [] } }))).toBe("agent");
	});

	it("groups executions from multiple models and attempts under their dataset example", () => {
		const later = result({ _id: "later", sampleIndex: 2 });
		const first = result({ _id: "first" });
		const secondModel = result({ _id: "second", modelId: "model-b" });
		const retry = result({ _id: "retry", runIndex: 1 });

		expect(groupResultsBySample([later, first, secondModel, retry])).toEqual([
			{ sampleIndex: 0, executions: [first, secondModel, retry] },
			{ sampleIndex: 2, executions: [later] },
		]);
	});

	it("shows text-only inputs directly and preserves other input fields", () => {
		expect(inputPreview('{"text":"Route this ticket"}')).toBe("Route this ticket");
		expect(inputPreview("Plain text")).toBe("Plain text");
		expect(inputPreview('{"prompt":"Can I expense a chair?"}')).toBe("Can I expense a chair?");
		expect(inputPreview('{"question":"Who approves travel?","context":"Policy v2"}')).toBe("question: Who approves travel?\ncontext: Policy v2");
		expect(inputPreview('{"items":[1,2]}')).toBe('items: [1,2]');
		expect(inputPreview("[1,2]")).toBe("[1,2]");
		// Every field is kept, one readable line each.
		expect(inputPreview('{"text":"Route this ticket","queue":"billing"}')).toBe("text: Route this ticket\nqueue: billing");
	});

	it("calculates confidence and direction-aware baseline deltas", () => {
		const results = [
			result({ scores: { accuracy: 0.8, hallucinationRate: 0.3 } }),
			result({ _id: "r2", modelId: "model-a", scores: { accuracy: 1, hallucinationRate: 0.1 } }),
			result({ _id: "r3", modelId: "model-b", scores: { accuracy: 0.6, hallucinationRate: 0.4 } }),
		];
		expect(scoreStats(results, "accuracy")?.mean).toBeCloseTo(0.8);
		expect(scoreStats(results, "accuracy")?.count).toBe(3);
		expect(regressionDelta(results, "model-b", "model-a", "accuracy")).toBeCloseTo(-0.3);
		expect(regressionDelta(results, "model-b", "model-a", "hallucinationRate")).toBeCloseTo(-0.2);
	});
});

describe("passedAnswers", () => {
	const answer = (scores: Record<string, number>, cost: number | null, modelId = "a") =>
		({ _id: "r", modelId, sampleIndex: 0, runIndex: 0, input: "", expectedOutput: "", actualOutput: "", scores, metadata: { cost } });

	it("shares the cost of every answer over the ones that passed", () => {
		const results = [answer({ accuracy: 1 }, 0.01), answer({ accuracy: 0.9, hallucinationRate: 0.9 }, 0.01), answer({}, 0.01), answer({ accuracy: 0.7 }, 0.01), answer({ accuracy: 0 }, 5, "b")];
		expect(passedAnswers(results, "a", 65)).toEqual({ passed: 2, total: 4, costUsd: 0.02 });
		expect(passedAnswers(results, "b", 65)).toEqual({ passed: 0, total: 1, costUsd: null });
		expect(passedAnswers(results, "none", 65)).toBeNull();
	});

	it("has no cost when one answer's cost is unknown", () => {
		expect(passedAnswers([answer({ accuracy: 1 }, 0.01), answer({ accuracy: 1 }, null)], "a", 65)?.costUsd).toBeNull();
	});
});
