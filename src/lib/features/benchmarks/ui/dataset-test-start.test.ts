import { describe, expect, it } from "vitest";
import { casesNeedImages, modelsToStartWith, shortlistWithoutImageInput } from "./dataset-test-start";

describe("modelsToStartWith", () => {
	const catalog = [
		{ _id: "m1", identifier: "openai/gpt-4o" },
		{ _id: "m2", identifier: "anthropic/claude-sonnet" },
		{ _id: "m3", identifier: "google/gemini" },
	];

	it("starts from the models chosen in the project's comparisons", () => {
		const comparisons = [
			{ winnerInferenceId: "anthropic/claude-sonnet", finalistInferenceIds: ["google/gemini"] },
			{},
			{ winnerInferenceId: "openai/gpt-4o" },
			{ winnerInferenceId: "anthropic/claude-sonnet" },
			{ winnerInferenceId: "retired/model" },
		];
		expect(modelsToStartWith(comparisons, catalog)).toEqual({ modelIds: ["m2", "m1"], source: "chosen" });
	});

	it("falls back to the latest finalists, then leaves it to the suggestions", () => {
		const comparisons = [
			{ finalistInferenceIds: [] },
			{ finalistInferenceIds: ["google/gemini", "retired/model", "openai/gpt-4o"] },
			{ finalistInferenceIds: ["anthropic/claude-sonnet"] },
		];
		expect(modelsToStartWith(comparisons, catalog)).toEqual({ modelIds: ["m3", "m1"], source: "finalists" });
		expect(modelsToStartWith([{}], catalog)).toEqual({ modelIds: [], source: null });
	});
});

describe("image cases", () => {
	it("spots datasets that send images", () => {
		expect(casesNeedImages([{}, { files: [{ mimeType: "application/pdf" }] }])).toBe(false);
		expect(casesNeedImages([{}, { files: [{ mimeType: "image/png" }] }])).toBe(true);
	});

	it("lists picked models that can't read images", () => {
		const catalog = [
			{ _id: "m1", displayName: "Sees", capabilities: ["Vision"] },
			{ _id: "m2", displayName: "Blind", capabilities: ["chat"] },
			{ _id: "m3", displayName: "Unselected", capabilities: ["chat"] },
		];
		const blind = shortlistWithoutImageInput(["m1", "m2", "gone"], catalog, (model) => model.capabilities.includes("Vision"));
		expect(blind.map((model) => model.displayName)).toEqual(["Blind"]);
	});
});
