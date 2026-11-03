import { EVALUATION_SCENARIO_SEEDS } from "../../../../modules/evaluation-scenarios/evaluation-scenario.catalog";
import { AVAILABLE_METRICS } from "../../../evaluations/workflows/runs/evaluation.schema";
import type { GoldenDatasetSample } from "./golden-dataset.schema";
import { getCatalogEntry } from "./sample-catalog";

const AVAILABLE_METRICS_SET = new Set<string>(AVAILABLE_METRICS);

/** Max inferred metrics from row-level criteria on custom datasets. */
const MAX_ROW_CRITERIA_METRICS = 8;

export interface DatasetMetricsInput {
	isSample?: boolean;
	sampleId?: string;
}

/** Normalize metric id for comparison. */
export function normalizeMetricId(value: string): string {
	return value.trim();
}

/** Map common scenario metric names to AVAILABLE_METRICS when possible. */
function mapToKnownMetric(metric: string): string {
	const normalized = normalizeMetricId(metric).toLowerCase();
	const aliases: Record<string, string> = {
		groundedness: "accuracy",
		factual_accuracy: "accuracy",
		numerical_accuracy: "accuracy",
		task_accuracy: "accuracy",
		policy_accuracy: "accuracy",
		execution_accuracy: "accuracy",
		correctness: "accuracy",
		precision: "accuracy",
		recall: "accuracy",
		f1: "accuracy",
		falsepositiverate: "accuracy",
		format_compliance: "formatCompliance",
		formatcompliance: "formatCompliance",
	};
	if (aliases[normalized]) return aliases[normalized];
	for (const known of AVAILABLE_METRICS) {
		if (known.toLowerCase() === normalized) return known;
	}
	return metric;
}

function uniqueMetrics(metrics: string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const m of metrics) {
		const mapped = mapToKnownMetric(m);
		const key = mapped.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		if (AVAILABLE_METRICS_SET.has(mapped as (typeof AVAILABLE_METRICS)[number])) {
			out.push(mapped);
		}
	}
	return out;
}

function metricsFromSampleCatalog(sampleId: string): string[] {
	const entry = getCatalogEntry(sampleId);
	const scenario = EVALUATION_SCENARIO_SEEDS.find((s) => s.id === sampleId);
	const fromCatalog = entry?.evaluationCriteria ?? [];
	const fromScenario = scenario?.evalMetrics ?? [];
	return uniqueMetrics([...fromCatalog, ...fromScenario]);
}

function metricsFromRowTags(samples: GoldenDatasetSample[]): string[] {
	const collected: string[] = [];
	for (const row of samples) {
		for (const tag of row.tags) {
			collected.push(tag);
			if (collected.length >= MAX_ROW_CRITERIA_METRICS * 2) break;
		}
	}
	return uniqueMetrics(collected).slice(0, MAX_ROW_CRITERIA_METRICS);
}

/**
 * Suggest evaluation metrics from catalog metadata and optional test-case tags.
 * Custom datasets without metric-like tags return [] — user must pick metrics manually.
 */
export function inferSuggestedMetrics(
	dataset: DatasetMetricsInput,
	versionSamples?: GoldenDatasetSample[],
): string[] {
	if (dataset.isSample && dataset.sampleId) {
		return metricsFromSampleCatalog(dataset.sampleId);
	}
	if (versionSamples?.length) {
		const fromRows = metricsFromRowTags(versionSamples);
		if (fromRows.length > 0) return fromRows;
	}
	return [];
}
