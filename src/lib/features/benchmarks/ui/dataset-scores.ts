/** Which scores a benchmark can use for its dataset, and which to keep when the dataset changes. Pure. */
import { preselectMetrics } from "../../../find/scenario-fit";
import type { GoldenDatasetCaseKind } from "../../golden-datasets/workflows/datasets/golden-dataset.schema";
import { BENCHMARK_METRIC_DEFINITIONS } from "../workflows/runs/benchmark.schema";
import { TICKET_ROUTING_METRICS } from "../workflows/runs/ticket-routing";

/** The metrics offered for a dataset: those that work on its kinds of case, and those it suggests. */
export function metricChoices(suggested: string[], taskKinds: GoldenDatasetCaseKind[], includeRetrieverMetrics: boolean): string[] {
	const known = BENCHMARK_METRIC_DEFINITIONS.filter(
		(metric) =>
			(includeRetrieverMetrics || metric.scope !== "retriever") &&
			(!Object.hasOwn(TICKET_ROUTING_METRICS, metric.id) || suggested.includes(metric.id)) &&
			(taskKinds.length === 0 || taskKinds.some((kind) => (metric.applicableKinds as readonly GoldenDatasetCaseKind[]).includes(kind))),
	).map((metric): string => metric.id);
	return [...known, ...suggested.filter((metric) => !known.some((id) => id.toLowerCase() === metric.toLowerCase()))];
}

/**
 * The scores for a newly chosen dataset: the ones it starts with, changed by hand the same way as
 * before. A score added by hand stays only when the new dataset offers it; `dropped` names those that don't.
 */
export function scoresForDataset(input: {
	selected: string[];
	/** What the previous dataset started with. Null when that isn't known. */
	previousStart: string[] | null;
	suggested: string[];
	scenarioMetrics?: string[];
	/** What the new dataset offers. */
	choices: string[];
}): { metrics: string[]; start: string[]; dropped: string[] } {
	const { selected, previousStart, suggested } = input;
	const start = preselectMetrics(suggested, input.scenarioMetrics);
	if (selected.length === 0) return { metrics: start, start, dropped: [] };
	const added = previousStart
		? selected.filter((metric) => !previousStart.includes(metric) && input.choices.includes(metric))
		: selected.filter((metric) => suggested.includes(metric));
	const removed = new Set((previousStart ?? []).filter((metric) => !selected.includes(metric)));
	const changed = [...new Set([...start.filter((metric) => !removed.has(metric)), ...added])];
	const metrics = changed.length > 0 ? changed : start;
	return { metrics, start, dropped: selected.filter((metric) => !metrics.includes(metric) && !previousStart?.includes(metric)) };
}
