/**
 * Scenario → model-capability matching rules, shared between client UIs
 * (benchmark wizard, registry browse) and server-side registry filtering.
 *
 * Scenarios and models have no DB link; relevance is computed from the
 * scenario's category/input types against a model's capability strings.
 */

/** Maps catalog scenario categories to preset requirement task types. */
const CATEGORY_TASK_TYPE: Record<string, string> = {
	Safety: "classification",
	Security: "classification",
	RAG: "chat",
	Multimodal: "multimodal",
	Text: "summarization",
	NLP: "extraction",
	Agents: "reasoning",
	Developer: "code",
	FinOps: "classification",
	Monitoring: "classification",
	Conversational: "chat",
	Embeddings: "embedding",
	Documents: "vision",
	Vision: "vision",
	Video: "multimodal",
	Audio: "multimodal",
};

const DEFAULT_TASK_TYPE = "chat";

export function taskTypeForScenarioCategory(category: string): string {
	return CATEGORY_TASK_TYPE[category] ?? DEFAULT_TASK_TYPE;
}

export type DatasetFamily = "generation" | "rag" | "agent" | "conversation" | "safety" | "retrieval";

/** Catalog category to the dataset family and metric pack a workspace template should use. */
export function datasetFamilyForScenarioCategory(category: string): DatasetFamily {
	switch (category) {
		case "Safety":
		case "Security":
			return "safety";
		case "RAG":
			return "rag";
		case "Agents":
			return "agent";
		case "Conversational":
			return "conversation";
		case "Embeddings":
			return "retrieval";
		default:
			return "generation";
	}
}

export function metricPackForScenarioCategory(category: string): string[] {
	switch (datasetFamilyForScenarioCategory(category)) {
		case "rag":
			return ["faithfulness", "factual_correctness"];
		case "agent":
			return ["task_success_rate", "tool_accuracy"];
		case "conversation":
			return ["accuracy"];
		case "safety":
			return ["label_match"];
		case "retrieval":
			return ["recall_at_5", "mrr", "ndcg_at_5"];
		default:
			return ["accuracy", "completeness"];
	}
}

/** Mirrors preset matching — capabilities required per task type. */
const TASK_CAPABILITY_MAP: Record<string, string[]> = {
	chat: ["chat", "conversation", "text-to-text", "text-generation"],
	code: ["code", "code-generation", "code-completion"],
	embedding: ["embedding", "embeddings"],
	vision: ["vision", "image-understanding", "multimodal"],
	summarization: ["summarization", "text-generation", "text-to-text"],
	classification: ["classification", "text-generation", "text-to-text"],
	extraction: ["extraction", "text-generation", "text-to-text"],
	translation: ["translation", "text-generation", "text-to-text"],
	reasoning: ["reasoning", "text-generation", "text-to-text"],
	multimodal: ["multimodal", "vision", "audio"],
};

/** Minimal scenario shape needed for capability matching. */
export interface ScenarioForMatch {
	id: string;
	title: string;
	category: string;
	inputType?: string[];
}

export function normalizeCapability(value: string): string {
	return value.trim().toLowerCase();
}

/** Capabilities a model must expose to be relevant for a catalog scenario. */
export function requiredCapabilitiesForScenario(scenario: ScenarioForMatch): string[] {
	const taskType = taskTypeForScenarioCategory(scenario.category);
	const caps = [...(TASK_CAPABILITY_MAP[taskType] ?? [taskType])].map(normalizeCapability);

	const inputTypes = (scenario.inputType ?? []).map(normalizeCapability);
	if (inputTypes.some((t) => t === "audio" || t === "transcript")) {
		caps.push("audio", "speech", "voice", "multimodal", "transcription");
	}
	if (inputTypes.includes("video")) {
		caps.push("video", "multimodal");
	}
	if (inputTypes.some((t) => t === "image" || t === "vision")) {
		caps.push("vision", "image", "multimodal");
	}
	if (/embed/i.test(scenario.title) || scenario.id.includes("EMBED")) {
		caps.push("embedding", "embeddings");
	}

	return [...new Set(caps)];
}

/** Loose overlap check between a capability list and a scenario's required capabilities. */
export function capabilitiesMatchScenario(
	capabilities: string[],
	scenario: ScenarioForMatch,
): boolean {
	const required = requiredCapabilitiesForScenario(scenario);
	const normalized = capabilities.map(normalizeCapability).filter(Boolean);
	if (normalized.length === 0) return false;
	return required.some((cap) =>
		normalized.some((mc) => mc === cap || mc.includes(cap) || cap.includes(mc)),
	);
}

/** Percentage of required capabilities matched (0–100). */
export function capabilityFitScoreForScenario(
	capabilities: string[],
	scenario: ScenarioForMatch,
): number {
	const required = requiredCapabilitiesForScenario(scenario);
	const normalized = capabilities.map(normalizeCapability).filter(Boolean);
	const matched = required.filter((cap) =>
		normalized.some((mc) => mc === cap || mc.includes(cap) || cap.includes(mc)),
	);
	if (matched.length === 0) return 0;
	return Math.round((matched.length / required.length) * 100);
}
