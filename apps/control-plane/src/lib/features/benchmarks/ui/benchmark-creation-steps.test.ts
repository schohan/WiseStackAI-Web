import { describe, expect, it } from "vitest";
import {
	canSelectBenchmarkStep,
	benchmarkStepBlockedReason,
	type BenchmarkStepGate,
} from "./benchmark-creation-steps";

const empty: BenchmarkStepGate = { name: "", modelCount: 0, hasDataset: false };

describe("canSelectBenchmarkStep", () => {
	it("always allows Details and locks everything else until a title exists", () => {
		expect(canSelectBenchmarkStep("details", empty)).toBe(true);
		expect(canSelectBenchmarkStep("models", empty)).toBe(false);
		expect(canSelectBenchmarkStep("dataset", empty)).toBe(false);
		expect(canSelectBenchmarkStep("run", empty)).toBe(false);
		expect(benchmarkStepBlockedReason("models", empty)).toBe("Add a benchmark title first");
	});

	it("unlocks Models once a title is set, and Dataset once a model is selected", () => {
		const named: BenchmarkStepGate = { name: "  Q4 comparison  ", modelCount: 0, hasDataset: false };
		expect(canSelectBenchmarkStep("models", named)).toBe(true);
		expect(canSelectBenchmarkStep("dataset", named)).toBe(false);
		expect(benchmarkStepBlockedReason("dataset", named)).toBe("Select at least one model first");

		const withModels: BenchmarkStepGate = { ...named, modelCount: 2 };
		expect(canSelectBenchmarkStep("dataset", withModels)).toBe(true);
		expect(canSelectBenchmarkStep("run", withModels)).toBe(false);
		expect(benchmarkStepBlockedReason("run", withModels)).toBe("Attach a dataset first");
	});

	it("unlocks Run only after a dataset is attached", () => {
		const ready: BenchmarkStepGate = { name: "Q4 comparison", modelCount: 1, hasDataset: true };
		expect(canSelectBenchmarkStep("run", ready)).toBe(true);
		expect(benchmarkStepBlockedReason("run", ready)).toBeNull();
	});
});
