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

/** A price stored per 1K tokens, shown per 1M: "$2.50". Small prices keep enough digits never to read as $0. */
export function formatPer1MPrice(per1k: number): string {
	const price = per1k * 1_000;
	if (price <= 0) return "$0";
	if (price < 0.01) return `$${Number(price.toPrecision(2))}`;
	return `$${price.toFixed(2)}`;
}

/** "$2.50 in / $15.00 out per 1M", or "Price varies (router)" when the catalog has no fixed price. */
export function formatModelPrice(pricing: PerKPricing): string {
	if (!hasKnownPrice(pricing)) return "Price varies (router)";
	return `${formatPer1MPrice(pricing.input1kTokens)} in / ${formatPer1MPrice(pricing.output1kTokens)} out per 1M`;
}

export type ModelSort = "context" | "input-price" | "name";

export const MODEL_SORTS: { id: ModelSort; label: string }[] = [
	{ id: "context", label: "Largest context" },
	{ id: "input-price", label: "Lowest input price" },
	{ id: "name", label: "Name" },
];

interface SortableRow {
	modelName: string;
	pricing: PerKPricing;
	contextWindow: number;
}

/**
 * Orders catalog rows. The order never depends on what is chosen, so rows stay put as people pick.
 * Except by name, models without a fixed price come last.
 */
export function sortModelRows<T extends SortableRow>(rows: T[], sort: ModelSort): T[] {
	return [...rows].sort((a, b) => {
		if (sort === "name") return a.modelName.localeCompare(b.modelName, "en", { numeric: true });
		const knownDiff = Number(hasKnownPrice(b.pricing)) - Number(hasKnownPrice(a.pricing));
		if (knownDiff !== 0) return knownDiff;
		if (sort === "input-price") {
			const price = a.pricing.input1kTokens - b.pricing.input1kTokens;
			if (price !== 0) return price;
		}
		return b.contextWindow - a.contextWindow;
	});
}
