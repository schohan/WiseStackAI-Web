import { describe, expect, it } from "vitest";
import {
	filterResults,
	groupResultsBySample,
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
