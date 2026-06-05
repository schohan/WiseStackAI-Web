import { taskTypeForScenarioCategory } from "./scenario-task-type";
import type { EvaluationScenarioSummary, PresetMatchResult } from "./types";

/** Mirrors preset matching — capabilities required per task type. */
const TASK_CAPABILITY_MAP: Record<string, string[]> = {
	chat: ["chat", "conversation"],
	code: ["code", "code-generation", "code-completion"],
	embedding: ["embedding", "embeddings"],
	vision: ["vision", "image-understanding", "multimodal"],
	summarization: ["summarization", "text-generation"],
	classification: ["classification", "text-generation"],
	extraction: ["extraction", "text-generation"],
	translation: ["translation", "text-generation"],
	reasoning: ["reasoning", "text-generation"],
	multimodal: ["multimodal", "vision", "audio"],
};

export interface RegistryModelForMatch {
	_id: string;
	displayName: string;
	identifier: string;
	provider: { name: string };
	capabilities?: string[];
	contextWindow?: number;
	pricing?: { input1kTokens: number; output1kTokens: number; currency?: string };
}

function normalizeCapability(value: string): string {
	return value.trim().toLowerCase();
}

/** Capabilities a model must expose to be relevant for a catalog scenario. */
export function requiredCapabilitiesForScenario(
	scenario: EvaluationScenarioSummary,
): string[] {
	const taskType = taskTypeForScenarioCategory(scenario.category);
	const caps = [...(TASK_CAPABILITY_MAP[taskType] ?? [taskType])].map(normalizeCapability);

	const inputTypes = (scenario.inputType ?? []).map(normalizeCapability);
	if (inputTypes.some((t) => t === "audio" || t === "transcript")) {
		caps.push("audio", "speech", "voice", "multimodal", "transcription");
	}
	if (inputTypes.some((t) => t === "image" || t === "vision")) {
		caps.push("vision", "image", "multimodal");
	}
	if (/embed/i.test(scenario.title) || scenario.id.includes("EMBED")) {
		caps.push("embedding", "embeddings");
	}

	return [...new Set(caps)];
}

export function modelMatchesScenario(
	model: RegistryModelForMatch,
	scenario: EvaluationScenarioSummary,
): boolean {
	const required = requiredCapabilitiesForScenario(scenario);
	const modelCaps = (model.capabilities ?? []).map(normalizeCapability);
	if (modelCaps.length === 0) return false;
	return required.some((cap) =>
		modelCaps.some((mc) => mc === cap || mc.includes(cap) || cap.includes(mc)),
	);
}

function fitScoreForModel(
	model: RegistryModelForMatch,
	scenario: EvaluationScenarioSummary,
): number {
	const required = requiredCapabilitiesForScenario(scenario);
	const modelCaps = (model.capabilities ?? []).map(normalizeCapability);
	const matched = required.filter((cap) =>
		modelCaps.some((mc) => mc === cap || mc.includes(cap) || cap.includes(mc)),
	);
	if (matched.length === 0) return 0;
	return Math.round((matched.length / required.length) * 100);
}

/** Convert registry models into ranked match rows for the scenario. */
export function modelsToScenarioMatches(
	models: RegistryModelForMatch[],
	scenario: EvaluationScenarioSummary,
): PresetMatchResult[] {
	return models
		.filter((model) => modelMatchesScenario(model, scenario))
		.map((model) => {
			const fitScore = fitScoreForModel(model, scenario);
			const pricing = model.pricing ?? {
				input1kTokens: 0,
				output1kTokens: 0,
				currency: "USD",
			};
			return {
				modelId: model._id,
				modelName: model.displayName ?? model.identifier,
				providerName: model.provider?.name ?? "Unknown",
				fitScore,
				criteriaMet: { taskType: fitScore > 0 },
				pricing: {
					input1kTokens: pricing.input1kTokens,
					output1kTokens: pricing.output1kTokens,
					currency: pricing.currency ?? "USD",
				},
				contextWindow: model.contextWindow ?? 0,
			};
		})
		.sort((a, b) => b.fitScore - a.fitScore);
}
