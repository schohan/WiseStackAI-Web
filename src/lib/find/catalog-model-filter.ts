import { hasKnownPrice } from "../features/model-registry/workflows/catalog/model-pricing";
import { registryCapabilityMatchesFilter } from "../features/model-registry/workflows/catalog/registry-capabilities";

/** Match catalog model capabilities against selected use-case filter labels. */
export function catalogCapabilitiesMatchFilters(
	capabilities: string[],
	filterLabels: string[],
): boolean {
	if (!filterLabels.length) return true;
	if (!(capabilities ?? []).length) return false;
	return registryCapabilityMatchesFilter(capabilities, filterLabels);
}

export interface CatalogRangeFilter {
	/** 0 means any context window. */
	minContextTokens: number;
	/** Null means no maximum input price. */
	maxPriceInput: number | null;
	/** Null means no maximum output price. */
	maxPriceOutput: number | null;
}

/** True when a catalog model is inside the context-window and price bounds. */
export function catalogModelMatchesRange(
	model: {
		contextWindow?: number;
		pricing?: { input1kTokens: number; output1kTokens: number };
	},
	filters: CatalogRangeFilter,
): boolean {
	const contextWindow = model.contextWindow ?? 0;
	if (filters.minContextTokens > 0 && contextWindow < filters.minContextTokens) {
		return false;
	}
	if ((filters.maxPriceInput != null || filters.maxPriceOutput != null) && model.pricing && !hasKnownPrice(model.pricing)) return false;
	const inputPrice = model.pricing?.input1kTokens ?? 0;
	const outputPrice = model.pricing?.output1kTokens ?? 0;
	if (filters.maxPriceInput != null && inputPrice > filters.maxPriceInput) return false;
	if (filters.maxPriceOutput != null && outputPrice > filters.maxPriceOutput) return false;
	return true;
}
