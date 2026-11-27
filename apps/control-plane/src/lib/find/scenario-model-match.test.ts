import { describe, expect, it } from "vitest";
import {
	modelMatchesScenario,
	modelsToScenarioMatches,
	requiredCapabilitiesForScenario,
} from "./scenario-model-match";
import type { EvaluationScenarioSummary } from "./types";

const chatScenario: EvaluationScenarioSummary = {
	id: "DOC_QA",
	title: "Document Q&A",
	category: "RAG",
	description: "Answer questions from documents.",
	enterpriseFunctions: [],
	inputType: ["question", "documents"],
	outputType: ["answer"],
	evalMetrics: ["accuracy"],
	typicalUseCases: [],
};

const audioScenario: EvaluationScenarioSummary = {
	...chatScenario,
	id: "MEETING_ACTION_ITEMS",
	title: "Meeting Action Extraction",
	category: "Multimodal",
	inputType: ["transcript", "audio"],
	outputType: ["structured_tasks"],
};

describe("scenario-model-match", () => {
	it("requires chat capabilities for RAG scenarios", () => {
		const caps = requiredCapabilitiesForScenario(chatScenario);
		expect(caps).toContain("chat");
	});

	it("includes audio capabilities for transcript scenarios", () => {
		const caps = requiredCapabilitiesForScenario(audioScenario);
		expect(caps.some((c) => c === "audio" || c === "multimodal")).toBe(true);
	});

	it("filters out models without matching capabilities", () => {
		const chatModel = {
			_id: "a",
			displayName: "Chat Model",
			identifier: "chat-1",
			provider: { name: "Test" },
			capabilities: ["chat"],
		};
		const embedModel = {
			_id: "b",
			displayName: "Embed Model",
			identifier: "embed-1",
			provider: { name: "Test" },
			capabilities: ["embedding"],
		};
		expect(modelMatchesScenario(chatModel, chatScenario)).toBe(true);
		expect(modelMatchesScenario(embedModel, chatScenario)).toBe(false);
	});

	it("ranks matching models by fit score", () => {
		const matches = modelsToScenarioMatches(
			[
				{
					_id: "a",
					displayName: "Strong",
					identifier: "strong",
					provider: { name: "P" },
					capabilities: ["chat", "conversation"],
				},
				{
					_id: "b",
					displayName: "Weak",
					identifier: "weak",
					provider: { name: "P" },
					capabilities: ["chat"],
				},
			],
			chatScenario,
		);
		expect(matches).toHaveLength(2);
		expect(matches[0].modelId).toBe("a");
		expect(matches[0].fitScore).toBeGreaterThanOrEqual(matches[1].fitScore);
	});
});
