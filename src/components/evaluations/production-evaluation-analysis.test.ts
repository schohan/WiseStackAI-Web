import { describe, expect, it } from "vitest";
import {
	filterResults,
	regressionDelta,
	scoreStats,
	taskKindFor,
	type ProductionEvaluationResult,
} from "./production-evaluation-analysis";

const result = (overrides: Partial<ProductionEvaluationResult>): ProductionEvaluationResult => ({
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

describe("production evaluation analysis", () => {
	it("filters optional tags, statuses, and aggregate score without requiring them", () => {
		const results = [
			result({ tags: ["checkout"], status: "passed" }),
			result({ _id: "r2", modelId: "model-b", scores: { accuracy: 0.4 } }),
		];
		expect(filterResults(results, { modelId: "all", tag: "checkout", status: "passed", minScore: 0.7 })).toEqual([results[0]]);
		expect(filterResults(results, { modelId: "all", tag: "all", status: "completed", minScore: null })).toEqual([results[1]]);
	});

	it("identifies task renderers from optional evaluator fields", () => {
		expect(taskKindFor(result({ metadata: { contexts: [] } }))).toBe("rag");
		expect(taskKindFor(result({ taskKind: "structured-json" }))).toBe("structured");
		expect(taskKindFor(result({ metadata: { trajectory: [] } }))).toBe("agent");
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
