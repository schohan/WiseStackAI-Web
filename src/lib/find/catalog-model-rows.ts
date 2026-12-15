import type { RegistryModelForMatch } from "./scenario-model-match";
import type { ProjectMatchResult } from "./types";

export function catalogModelToRow(model: RegistryModelForMatch): ProjectMatchResult {
	const pricing = model.pricing ?? {
		input1kTokens: 0,
		output1kTokens: 0,
		currency: "USD",
	};
	return {
		modelId: model._id,
		modelName: model.displayName ?? model.identifier,
		providerName: model.provider?.name ?? "Unknown",
		fitScore: 0,
		criteriaMet: {},
		pricing: {
			input1kTokens: pricing.input1kTokens,
			output1kTokens: pricing.output1kTokens,
			currency: pricing.currency ?? "USD",
		},
		contextWindow: model.contextWindow ?? 0,
		inferenceId: model.identifier,
	};
}

export function catalogModelsToRows(models: RegistryModelForMatch[]): ProjectMatchResult[] {
	return models.map(catalogModelToRow);
}
