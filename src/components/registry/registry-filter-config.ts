import { formatPer1MPrice } from "../../lib/find/model-pricing";

/** Shared bounds for registry filter sliders (sidebar + query building). */
export const REGISTRY_CONTEXT_MAX = 2_000_000;
export const REGISTRY_CONTEXT_STEP = 4_000;

export const REGISTRY_PRICE_INPUT_MAX = 0.15;
export const REGISTRY_PRICE_OUTPUT_MAX = 0.15;
export const REGISTRY_PRICE_STEP = 0.001;

export const REGISTRY_LEADERBOARD_SCORE_SLIDER_MAX = 100;
export const REGISTRY_LEADERBOARD_SCORE_STEP = 1;

export interface RegistryFilters {
	provider: string;
	capabilities: string[];
	minContextTokens: number;
	maxPriceInput: number;
	maxPriceOutput: number;
	minMmluPercent: number;
	minHumanEvalPercent: number;
	status: string;
	hipaa: boolean;
	gdpr: boolean;
	soc2: boolean;
	multiHostOnly: boolean;
	minUptimePercent: number;
}

export function defaultRegistryFilters(): RegistryFilters {
	return {
		provider: "",
		capabilities: [],
		minContextTokens: 0,
		maxPriceInput: REGISTRY_PRICE_INPUT_MAX,
		maxPriceOutput: REGISTRY_PRICE_OUTPUT_MAX,
		minMmluPercent: 0,
		minHumanEvalPercent: 0,
		status: "",
		hipaa: false,
		gdpr: false,
		soc2: false,
		multiHostOnly: false,
		minUptimePercent: 0,
	};
}

export function formatContextFilterValue(tokens: number): string {
	if (tokens <= 0) return "Any";
	if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M+`;
	if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K+`;
	return `${tokens}+`;
}

/** Slider values are per 1K tokens, as stored; they are shown per 1M, like the prices beside them. */
export function formatPriceFilterMax(price: number, ceiling: number): string {
	if (price >= ceiling) return "Any";
	if (price <= 0) return "$0";
	return `≤ ${formatPer1MPrice(price)}`;
}

export function formatLeaderboardScoreFilterMin(percent: number): string {
	if (percent <= 0) return "Any";
	return `≥ ${percent}%`;
}

export function countActiveRegistryFilters(filters: RegistryFilters): number {
	let n = 0;
	if (filters.provider) n++;
	n += filters.capabilities.length;
	if (filters.minContextTokens > 0) n++;
	if (filters.maxPriceInput < REGISTRY_PRICE_INPUT_MAX) n++;
	if (filters.maxPriceOutput < REGISTRY_PRICE_OUTPUT_MAX) n++;
	if (filters.minMmluPercent > 0) n++;
	if (filters.minHumanEvalPercent > 0) n++;
	if (filters.status) n++;
	if (filters.hipaa) n++;
	if (filters.gdpr) n++;
	if (filters.soc2) n++;
	if (filters.multiHostOnly) n++;
	if (filters.minUptimePercent > 0) n++;
	return n;
}
