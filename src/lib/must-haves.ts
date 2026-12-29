/**
 * Must-haves: the most a model may cost for a request and the longest it may take on average. They are
 * set on a comparison, carried into its dataset tests, and checked against what a run measured.
 */
import { costPer1000 } from "./quick-compare-page";
import { formatLatency, formatUsd } from "./provider-usage";
import type { BenchmarkLimits } from "./find/types";

export interface MustHaves {
	maxAvgLatencyMs: number | null;
	perRequestUsd: number | null;
}

export const NO_MUST_HAVES: MustHaves = { maxAvgLatencyMs: null, perRequestUsd: null };

export function hasMustHaves(limits: MustHaves | null | undefined): limits is MustHaves {
	return limits?.maxAvgLatencyMs != null || limits?.perRequestUsd != null;
}

/** A request body's must-haves. A field left out or null is no limit; null when a value isn't a positive number. */
export function readMustHaves(raw: unknown): MustHaves | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const out: MustHaves = { ...NO_MUST_HAVES };
	for (const key of ["maxAvgLatencyMs", "perRequestUsd"] as const) {
		const value = (raw as Record<string, unknown>)[key];
		if (value === undefined || value === null) continue;
		if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
		out[key] = value;
	}
	return out;
}

/** A dataset test keeps the same limits in its requirements. */
export function mustHavesOf(requirements: BenchmarkLimits | null | undefined): MustHaves {
	return { maxAvgLatencyMs: requirements?.maxAvgLatencyMs ?? null, perRequestUsd: requirements?.maxBudget?.perRequestUsd ?? null };
}

/** "at most 2.0 s on average and $0.01 a request ($10.00 per 1,000)"; null when there are none. */
export function mustHavesText(limits: MustHaves | null | undefined): string | null {
	if (!hasMustHaves(limits)) return null;
	const parts = [
		limits.maxAvgLatencyMs != null ? `${formatLatency(limits.maxAvgLatencyMs)} on average` : null,
		limits.perRequestUsd != null ? `${requestCost(limits.perRequestUsd)} a request (${costPer1000(limits.perRequestUsd)} per 1,000)` : null,
	].filter(Boolean);
	return `at most ${parts.join(" and ")}`;
}

/** What one request costs: "$0.01", not "$0.0100". */
export function requestCost(value: number): string {
	return formatUsd(value).replace(/(\.\d\d\d*?)0+$/, "$1");
}

export interface MeasuredModel {
	latencyMs: number | null;
	/** Average cost of one request. */
	costUsd: number | null;
}

export interface MustHaveCheck {
	id: "latency" | "cost";
	/** A limit the run couldn't measure is not met, as in a dataset test's recommendations. */
	state: "met" | "over" | "unknown";
	/** "3.2 s on average, limit 2.0 s" */
	text: string;
}

export function checkMustHaves(limits: MustHaves | null | undefined, model: MeasuredModel): MustHaveCheck[] {
	if (!limits) return [];
	const check = (id: MustHaveCheck["id"], limit: number | null, value: number | null, format: (value: number) => string, noun: string): MustHaveCheck[] =>
		limit === null ? [] : [{
			id,
			state: value === null ? "unknown" : value > limit ? "over" : "met",
			text: value === null ? `${noun} not measured, limit ${format(limit)}` : `${format(value)} ${id === "latency" ? "on average" : "a request"}, limit ${format(limit)}`,
		}];
	return [
		...check("latency", limits.maxAvgLatencyMs, model.latencyMs, formatLatency, "Speed"),
		...check("cost", limits.perRequestUsd, model.costUsd, requestCost, "Cost"),
	];
}

export function meetsMustHaves(limits: MustHaves | null | undefined, model: MeasuredModel): boolean {
	return checkMustHaves(limits, model).every((item) => item.state === "met");
}

/** What a request would cost at list price, to suggest models before anything has run. */
export function estimatedRequestUsd(
	pricing: { input1kTokens: number; output1kTokens: number } | undefined,
	tokens: { inputTokensPerRequest: number; outputTokensPerRequest: number },
): number | null {
	if (!pricing || pricing.input1kTokens < 0 || pricing.output1kTokens < 0) return null;
	return (pricing.input1kTokens * tokens.inputTokensPerRequest + pricing.output1kTokens * tokens.outputTokensPerRequest) / 1000;
}
