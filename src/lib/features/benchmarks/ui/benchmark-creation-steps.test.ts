import { describe, expect, it } from "vitest";
import {
	BENCHMARK_CREATION_STEPS,
	canSelectBenchmarkStep,
	benchmarkStepBlockedReason,
	defaultBenchmarkName,
	preselectedShortlist,
	casesNeedImages,
	shortlistWithoutImageInput,
	type BenchmarkStepGate,
} from "./benchmark-creation-steps";

const empty: BenchmarkStepGate = { hasScenario: false, modelCount: 0, hasDataset: false };
const scenarioOnly: BenchmarkStepGate = { hasScenario: true, modelCount: 0, hasDataset: false };

describe("canSelectBenchmarkStep", () => {
	it("opens on Scenario and locks every later step until one is chosen", () => {
		expect(BENCHMARK_CREATION_STEPS.map((step) => step.id)).toEqual(["scenario", "models", "dataset", "run"]);
		expect(canSelectBenchmarkStep("scenario", empty)).toBe(true);
		expect(canSelectBenchmarkStep("models", empty)).toBe(false);
		expect(benchmarkStepBlockedReason("models", empty)).toBe("Choose a scenario first");
		expect(canSelectBenchmarkStep("models", scenarioOnly)).toBe(true);
		expect(canSelectBenchmarkStep("dataset", scenarioOnly)).toBe(false);
		expect(canSelectBenchmarkStep("run", scenarioOnly)).toBe(false);
		expect(benchmarkStepBlockedReason("dataset", scenarioOnly)).toBe("Select at least one model first");
	});

	it("unlocks Dataset once a model is selected, and Run once a dataset is attached", () => {
		const withModels: BenchmarkStepGate = { hasScenario: true, modelCount: 2, hasDataset: false };
		expect(canSelectBenchmarkStep("dataset", withModels)).toBe(true);
		expect(canSelectBenchmarkStep("run", withModels)).toBe(false);
		expect(benchmarkStepBlockedReason("run", withModels)).toBe("Attach a dataset first");

		const ready: BenchmarkStepGate = { hasScenario: true, modelCount: 1, hasDataset: true };
		expect(canSelectBenchmarkStep("run", ready)).toBe(true);
		expect(benchmarkStepBlockedReason("run", ready)).toBeNull();
	});

	it("ends setup at Models for a shortlist-only scenario", () => {
		const shortlistOnly: BenchmarkStepGate = { hasScenario: true, modelCount: 2, hasDataset: true, runsSupported: false };
		expect(canSelectBenchmarkStep("models", shortlistOnly)).toBe(true);
		expect(canSelectBenchmarkStep("dataset", shortlistOnly)).toBe(false);
		expect(canSelectBenchmarkStep("run", shortlistOnly)).toBe(false);
		expect(benchmarkStepBlockedReason("dataset", shortlistOnly)).toBe("Runs can't call these models yet");
	});
});

describe("defaultBenchmarkName", () => {
	it("names the benchmark after the project and the day", () => {
		const day = new Date("2026-11-30T12:00:00Z");
		expect(defaultBenchmarkName("Support bot", day)).toBe("Support bot benchmark 30 Nov 2026");
		expect(defaultBenchmarkName("  ", day)).toBe("Benchmark 30 Nov 2026");
	});
});

describe("preselectedShortlist", () => {
	const catalog = [
		{ _id: "m1", identifier: "openai/gpt-4o" },
		{ _id: "m2", identifier: "anthropic/claude-sonnet" },
		{ _id: "m3", identifier: "google/gemini" },
	];

	it("starts from the project's Quick Compare winners", () => {
		const matches = [
			{ winnerInferenceId: "anthropic/claude-sonnet", models: [{ inferenceId: "google/gemini" }] },
			{ models: [{ inferenceId: "google/gemini" }] },
			{ winnerInferenceId: "openai/gpt-4o", models: [] },
			{ winnerInferenceId: "anthropic/claude-sonnet", models: [] },
			{ winnerInferenceId: "retired/model", models: [] },
		];
		expect(preselectedShortlist(matches, catalog)).toEqual({ modelIds: ["m2", "m1"], source: "winners" });
	});

	it("falls back to the latest Quick Compare's models, then to nothing", () => {
		const matches = [
			{ models: [] },
			{ models: [{ inferenceId: "google/gemini" }, { inferenceId: "retired/model" }, { inferenceId: "openai/gpt-4o" }] },
			{ models: [{ inferenceId: "anthropic/claude-sonnet" }] },
		];
		expect(preselectedShortlist(matches, catalog)).toEqual({ modelIds: ["m3", "m1"], source: "latest" });
		expect(preselectedShortlist([], catalog)).toEqual({ modelIds: [], source: null });
	});
});

describe("image cases", () => {
	it("spots datasets that send images", () => {
		expect(casesNeedImages([{}, { files: [{ mimeType: "application/pdf" }] }])).toBe(false);
		expect(casesNeedImages([{}, { files: [{ mimeType: "image/png" }] }])).toBe(true);
	});

	it("lists shortlisted models that can't read images", () => {
		const catalog = [
			{ _id: "m1", displayName: "Sees", capabilities: ["Vision"] },
			{ _id: "m2", displayName: "Blind", capabilities: ["chat"] },
			{ _id: "m3", displayName: "Unselected", capabilities: ["chat"] },
		];
		const blind = shortlistWithoutImageInput(["m1", "m2", "gone"], catalog, (model) => model.capabilities.includes("Vision"));
		expect(blind.map((model) => model.displayName)).toEqual(["Blind"]);
	});
});
