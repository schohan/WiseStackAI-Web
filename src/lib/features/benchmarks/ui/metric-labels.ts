import { BENCHMARK_METRIC_DEFINITIONS } from "../workflows/runs/benchmark.schema";

const DEFINITIONS = new Map(BENCHMARK_METRIC_DEFINITIONS.map((item) => [item.id as string, item]));

/**
 * A metric's name as the catalogue gives it, so setup, results and records agree
 * (`accuracy` is "Reference overlap": word overlap, not correctness).
 */
export function benchmarkMetricLabel(metric: string): string {
	if (metric.startsWith("field:")) return `Field: ${metric.slice("field:".length)}`;
	if (metric === "routing_valid_output") return "Invalid output";
	return DEFINITIONS.get(metric)?.label
		?? metric
			.replace(/([a-z])([A-Z])/g, "$1 $2")
			.replace(/_/g, " ")
			.replace(/^\w/, (first) => first.toUpperCase());
}

/** What the metric measures, from the catalogue; empty when it has no entry. */
export function benchmarkMetricDescription(metric: string): string {
	return DEFINITIONS.get(metric)?.description ?? "";
}

/** Metrics scored by word overlap with the expected answer (`text-overlap.ts`). */
export const OVERLAP_METRICS: ReadonlySet<string> = new Set(["accuracy", "completeness"]);
