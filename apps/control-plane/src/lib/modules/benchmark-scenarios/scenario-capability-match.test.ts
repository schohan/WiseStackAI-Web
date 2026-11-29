import { describe, expect, it } from "vitest";
import {
	capabilitiesMatchScenario,
	capabilityFitScoreForScenario,
	datasetFamilyForScenarioCategory,
	metricPackForScenarioCategory,
	requiredCapabilitiesForScenario,
	taskTypeForScenarioCategory,
	type ScenarioForMatch,
} from "./scenario-capability-match";

const ragScenario: ScenarioForMatch = {
	id: "DOC_QA",
	title: "Document Q&A",
	category: "RAG",
	inputType: ["question", "documents"],
};

const audioScenario: ScenarioForMatch = {
	id: "MEETING_ACTION_ITEMS",
	title: "Meeting Action Extraction",
	category: "Multimodal",
	inputType: ["transcript", "audio"],
};

const embeddingScenario: ScenarioForMatch = {
	id: "ENTERPRISE_SEARCH_EMBED",
	title: "Enterprise Search Embeddings",
	category: "RAG",
	inputType: ["text"],
};

describe("scenario-capability-match", () => {
	it("maps known categories to task types with chat fallback", () => {
		expect(taskTypeForScenarioCategory("RAG")).toBe("chat");
		expect(taskTypeForScenarioCategory("Developer")).toBe("code");
		expect(taskTypeForScenarioCategory("UnknownCategory")).toBe("chat");
	});

	it("maps scenario categories onto dataset families and metric packs", () => {
		expect(datasetFamilyForScenarioCategory("RAG")).toBe("rag");
		expect(datasetFamilyForScenarioCategory("Agents")).toBe("agent");
		expect(datasetFamilyForScenarioCategory("Conversational")).toBe("conversation");
		expect(datasetFamilyForScenarioCategory("Safety")).toBe("safety");
		expect(datasetFamilyForScenarioCategory("Text")).toBe("generation");
		expect(metricPackForScenarioCategory("RAG")).toEqual(["faithfulness", "factual_correctness"]);
		expect(metricPackForScenarioCategory("Safety")).toEqual(["label_match"]);
	});

	it("requires chat capabilities for RAG scenarios", () => {
		expect(requiredCapabilitiesForScenario(ragScenario)).toContain("chat");
	});

	it("augments required capabilities from audio input types", () => {
		const caps = requiredCapabilitiesForScenario(audioScenario);
		expect(caps).toContain("audio");
		expect(caps).toContain("transcription");
	});

	it("adds embedding capabilities for embedding-titled scenarios", () => {
		const caps = requiredCapabilitiesForScenario(embeddingScenario);
		expect(caps).toContain("embedding");
	});

	it("matches capability lists with loose substring overlap", () => {
		expect(capabilitiesMatchScenario(["Chat"], ragScenario)).toBe(true);
		expect(capabilitiesMatchScenario(["conversational-ai"], ragScenario)).toBe(true);
		expect(capabilitiesMatchScenario(["Text-to-text"], ragScenario)).toBe(true);
		expect(capabilitiesMatchScenario(["text-generation"], ragScenario)).toBe(true);
		expect(capabilitiesMatchScenario(["embedding"], ragScenario)).toBe(false);
		expect(capabilitiesMatchScenario([], ragScenario)).toBe(false);
	});

	it("treats Text-to-text as satisfying NLP task types", () => {
		const summarization: ScenarioForMatch = {
			id: "SUMM",
			title: "Summarize tickets",
			category: "Text",
		};
		expect(requiredCapabilitiesForScenario(summarization)).toContain("text-to-text");
		expect(capabilitiesMatchScenario(["Text-to-text"], summarization)).toBe(true);
		expect(capabilitiesMatchScenario(["text-generation"], summarization)).toBe(true);
	});

	it("scores fit as percentage of required capabilities matched", () => {
		const full = capabilityFitScoreForScenario(
			["chat", "conversation", "text-to-text", "text-generation"],
			ragScenario,
		);
		const partial = capabilityFitScoreForScenario(["chat"], ragScenario);
		expect(full).toBe(100);
		expect(partial).toBeGreaterThan(0);
		expect(partial).toBeLessThan(full);
		expect(capabilityFitScoreForScenario(["vision"], ragScenario)).toBe(0);
	});
});
