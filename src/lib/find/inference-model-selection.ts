import type { RegistryModelForMatch } from "./scenario-model-match";

/** Row shape from `GET /api/registry/inference-models`. */
export interface InferenceSelectionApiRow {
	inferenceId: string;
	name: string;
	outputModalities: string[];
	contextTokens: number;
	pricing: { input1kTokens: number; output1kTokens: number; currency: string };
	catalogModelId?: string;
	providerLabel: string;
	status?: string;
	compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean };
}

/** Map an active inference row to a registry model used in evaluation shortlists. */
export function inferenceRowToRegistryModel(
	row: InferenceSelectionApiRow,
): RegistryModelForMatch | null {
	const selectionId = row.catalogModelId?.trim();
	if (!selectionId) return null;

	return {
		_id: selectionId,
		displayName: row.name,
		identifier: row.inferenceId,
		provider: { name: row.providerLabel },
		capabilities: row.outputModalities,
		contextWindow: row.contextTokens,
		pricing: {
			input1kTokens: row.pricing.input1kTokens,
			output1kTokens: row.pricing.output1kTokens,
			currency: row.pricing.currency,
		},
	};
}

export async function fetchActiveInferenceModelsForSelection(): Promise<
	RegistryModelForMatch[]
> {
	const res = await fetch("/api/registry/inference-models?status=active&limit=200");
	if (!res.ok) throw new Error("Failed to load models");
	const data = (await res.json()) as { models: InferenceSelectionApiRow[] };
	return (data.models ?? [])
		.map(inferenceRowToRegistryModel)
		.filter((model): model is RegistryModelForMatch => model !== null);
}
