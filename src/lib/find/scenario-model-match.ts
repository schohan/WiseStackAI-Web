import type { ModelHost } from "./model-access";
import {
	capabilitiesMatchScenario,
	capabilityFitScoreForScenario,
} from "../modules/benchmark-scenarios/scenario-capability-match";
import type { BenchmarkScenarioSummary, ProjectMatchResult } from "./types";
import type { ModelComplianceFacts } from "./model-filter";

export { requiredCapabilitiesForScenario } from "../modules/benchmark-scenarios/scenario-capability-match";

export interface RegistryModelForMatch {
	_id: string;
	displayName: string;
	identifier: string;
	provider: { name: string };
	capabilities?: string[];
	readsImages?: boolean;
	discoveryCapabilities?: string[];
	contextWindow?: number;
	pricing?: { input1kTokens: number; output1kTokens: number; currency?: string };
	/** Certifications and regions from the catalog; feeds the project compliance filter. */
	compliance?: ModelComplianceFacts;
	/** Creator slug and hosts, for the org's model access lists (filter layer 1). */
	creatorSlug?: string;
	hosts?: ModelHost[];
}

export function modelMatchesScenario(
	model: RegistryModelForMatch,
	scenario: BenchmarkScenarioSummary,
): boolean {
	return capabilitiesMatchScenario(model.capabilities ?? [], scenario);
}

/** Convert registry models into ranked match rows for the scenario. */
export function modelsToScenarioMatches(
	models: RegistryModelForMatch[],
	scenario: BenchmarkScenarioSummary,
): ProjectMatchResult[] {
	return models
		.filter((model) => modelMatchesScenario(model, scenario))
		.map((model) => {
			const fitScore = capabilityFitScoreForScenario(model.capabilities ?? [], scenario);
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
