/** Price per 1K tokens as the catalog stores it. Routers report a negative sentinel. */
export interface PerKPricing {
	input1kTokens: number;
	output1kTokens: number;
}

/** False for router sentinels (negative) and non-numbers: the real price depends on the routed model. */
export function hasKnownPrice(pricing: PerKPricing): boolean {
	return (
		Number.isFinite(pricing.input1kTokens) &&
		Number.isFinite(pricing.output1kTokens) &&
		pricing.input1kTokens >= 0 &&
		pricing.output1kTokens >= 0
	);
}

/** "$0.0025 / $0.0150 / 1K", or "Price varies (router)" when the catalog has no fixed price. */
export function formatPerKPrice(pricing: PerKPricing): string {
	if (!hasKnownPrice(pricing)) return "Price varies (router)";
	return `$${pricing.input1kTokens.toFixed(4)} / $${pricing.output1kTokens.toFixed(4)} / 1K`;
}

export type ModelSort = "recommended" | "context" | "input-price";

interface SortableRow {
	modelId: string;
	pricing: PerKPricing;
	contextWindow: number;
}

/**
 * Orders catalog rows. Every sort puts models without a fixed price last. "recommended" also
 * puts already-chosen models first, then the largest context.
 */
export function sortModelRows<T extends SortableRow>(
	rows: T[],
	sort: ModelSort,
	chosen: ReadonlySet<string> = new Set(),
): T[] {
	return [...rows].sort((a, b) => {
		if (sort === "recommended") {
			const chosenDiff = Number(chosen.has(b.modelId)) - Number(chosen.has(a.modelId));
			if (chosenDiff !== 0) return chosenDiff;
		}
		const knownDiff = Number(hasKnownPrice(b.pricing)) - Number(hasKnownPrice(a.pricing));
		if (knownDiff !== 0) return knownDiff;
		if (sort === "input-price") {
			const price = a.pricing.input1kTokens - b.pricing.input1kTokens;
			if (price !== 0) return price;
		}
		return b.contextWindow - a.contextWindow;
	});
}
