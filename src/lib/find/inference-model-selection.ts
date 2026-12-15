import type { DiscoveryCategory } from "../features/model-registry/workflows/catalog/discovery-categories";
import { isOpenRouterNonProviderId } from "../features/model-registry/workflows/catalog/inference-model.schema";
import type { ModelHost } from "./model-access";
import type { RegistryModelForMatch } from "./scenario-model-match";

/** Row shape from `GET /api/registry/inference-models`. */
export interface InferenceSelectionApiRow {
	inferenceId: string;
	name: string;
	outputModalities: string[];
	readsImages?: boolean;
	discoveryCapabilities?: string[];
	contextTokens: number;
	pricing: { input1kTokens: number; output1kTokens: number; currency: string };
	catalogModelId?: string;
	providerLabel: string;
	status?: string;
	compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean; dataResidency?: string[] };
	creatorSlug?: string;
	hosts?: ModelHost[];
}

/** Registry browse already holds every row in memory; one page can return the full active set. */
const SELECTION_PAGE_SIZE = 15_000;

/** Map an active inference row to a registry model used in benchmark shortlists. */
export function inferenceRowToRegistryModel(
	row: InferenceSelectionApiRow,
): RegistryModelForMatch | null {
	if (isOpenRouterNonProviderId(row.inferenceId)) return null;
	const selectionId = row.catalogModelId?.trim();
	if (!selectionId) return null;

	return {
		_id: selectionId,
		displayName: row.name,
		identifier: row.inferenceId,
		provider: { name: row.providerLabel },
		capabilities: row.outputModalities,
		...(row.readsImages !== undefined && { readsImages: row.readsImages }),
		...(row.discoveryCapabilities && { discoveryCapabilities: row.discoveryCapabilities }),
		contextWindow: row.contextTokens,
		...(row.compliance && { compliance: row.compliance }),
		creatorSlug: row.creatorSlug ?? row.inferenceId.split("/")[0].toLowerCase(),
		...(row.hosts && { hosts: row.hosts }),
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
	const models: RegistryModelForMatch[] = [];
	let offset = 0;
	let total = Number.POSITIVE_INFINITY;

	while (offset < total) {
		const params = new URLSearchParams({
			status: "active",
			limit: String(SELECTION_PAGE_SIZE),
			offset: String(offset),
			sort: "displayName",
			order: "asc",
		});
		const res = await fetch(`/api/registry/inference-models?${params.toString()}`);
		if (!res.ok) throw new Error("Failed to load models");
		const data = (await res.json()) as {
			models?: InferenceSelectionApiRow[];
			total?: number;
		};
		const page = data.models ?? [];
		if (typeof data.total === "number" && Number.isFinite(data.total)) {
			total = data.total;
		} else if (page.length < SELECTION_PAGE_SIZE) {
			total = offset + page.length;
		}
		for (const row of page) {
			const model = inferenceRowToRegistryModel(row);
			if (model) models.push(model);
		}
		if (page.length === 0) break;
		offset += page.length;
	}

	return models;
}

export async function fetchPublishedDiscoveryCategories(signal?: AbortSignal): Promise<DiscoveryCategory[]> {
	const response = await fetch("/api/registry/discovery-categories", { signal });
	if (!response.ok) throw new Error("Unable to load discovery categories");
	const data = await response.json() as { categories: DiscoveryCategory[] };
	return data.categories;
}
