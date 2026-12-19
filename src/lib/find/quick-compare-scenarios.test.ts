import { describe, expect, it } from "vitest";
import { BENCHMARK_SCENARIO_SEEDS } from "../modules/benchmark-scenarios/benchmark-scenario.catalog";
import { canQuickCompareScenario, groupScenariosByCategory, modelMakesImages, quickCompareScenarioCategory } from "./quick-compare-scenarios";

describe("quick compare scenarios", () => {
	it("refuses exactly the scenarios whose models it can't call", () => {
		const refused = BENCHMARK_SCENARIO_SEEDS.filter((scenario) => !canQuickCompareScenario(scenario.id));
		expect(refused.map((scenario) => scenario.id).sort()).toEqual([
			"EMBEDDINGS_SEARCH", "RERANKING", "SPEECH_TO_TEXT", "SPEECH_TRANSLATION", "TEXT_TO_SPEECH", "VIDEO_GENERATION", "VIDEO_UNDERSTANDING",
		]);
	});

	it("allows General and asks for images only for image generation", () => {
		expect(canQuickCompareScenario(null)).toBe(true);
		expect(canQuickCompareScenario("IMAGE_GENERATION")).toBe(true);
		expect(quickCompareScenarioCategory("IMAGE_GENERATION")).toBe("text-to-image");
		expect(quickCompareScenarioCategory("CHAT_ASSISTANT")).toBeUndefined();
		expect(quickCompareScenarioCategory(null)).toBeUndefined();
	});

	it("tells image models from text and video models", () => {
		expect(modelMakesImages({ capabilities: ["Chat", "Text-to-image"] })).toBe(true);
		expect(modelMakesImages({ discoveryCapabilities: ["Text-to-image"] })).toBe(true);
		expect(modelMakesImages({ capabilities: ["Vision"], discoveryCapabilities: ["Text-to-video"] })).toBe(false);
		expect(modelMakesImages({})).toBe(false);
	});

	it("groups by category in name order", () => {
		const groups = groupScenariosByCategory([
			{ title: "Writing", category: "Text" },
			{ title: "Chat", category: "Agents" },
			{ title: "Summary", category: "Text" },
		]);
		expect(groups.map((group) => [group.category, group.scenarios.map((item) => item.title)])).toEqual([
			["Agents", ["Chat"]],
			["Text", ["Summary", "Writing"]],
		]);
	});
});
