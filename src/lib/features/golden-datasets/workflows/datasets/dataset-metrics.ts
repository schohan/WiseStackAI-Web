import { BENCHMARK_SCENARIO_SEEDS } from "../../../../modules/benchmark-scenarios/benchmark-scenario.catalog";
import {
  AVAILABLE_METRICS,
  RETRIEVER_METRIC_IDS,
} from "../../../benchmarks/workflows/runs/benchmark.schema";
import { parseTicketRoutingOutput, TICKET_ROUTING_METRIC_IDS } from "../../../benchmarks/workflows/runs/ticket-routing";
import { datasetFamilyForScenarioCategory } from "../../../../modules/benchmark-scenarios/scenario-capability-match";
import type { DatasetFamily, GoldenDatasetSample } from "./golden-dataset.schema";
import { getCatalogEntry } from "./sample-catalog";
import { presentSample, profileSamples, retrieverMetricsAvailable } from "./dataset-profile";
import { taskTypeUsesCriteria, type DatasetTaskType } from "../../../../dataset-task-types";

const AVAILABLE_METRICS_SET = new Set<string>(AVAILABLE_METRICS);
const RETRIEVER_METRICS = new Set<string>(RETRIEVER_METRIC_IDS);
const TOOL_METRICS = new Set(["tool_accuracy", "completion_rate", "task_success_rate"]);

/** Max inferred metrics from row-level criteria on custom datasets. */
const MAX_ROW_CRITERIA_METRICS = 8;

export interface DatasetMetricsInput {
	isSample?: boolean;
	sampleId?: string;
	/** Extraction datasets with fields default to field-level scoring. */
	taskType?: string;
	fieldSchema?: Array<{ name: string; type: string }>;
}

/** Research and custom datasets are judged on their criteria, plus the reference answer when cases have one. */
function criteriaMetrics(samples: GoldenDatasetSample[] = []): string[] {
	return samples.some(hasReference) ? ["rubric_score", "factual_correctness"] : ["rubric_score"];
}

/** Normalize metric id for comparison. */
export function normalizeMetricId(value: string): string {
	return value.trim();
}

/**
 * Map a catalog or tag name onto one implemented metric.
 * Distinct signals stay distinct: precision is not accuracy.
 */
function mapToKnownMetric(metric: string, family?: DatasetFamily): string | null {
	const normalized = normalizeMetricId(metric).toLowerCase().replace(/[\s-]+/g, "_");
	const aliases: Record<string, string> = {
		groundedness: "faithfulness",
		relevance: "answer_relevancy",
		factual_accuracy: "factual_correctness",
		correctness: "factual_correctness",
		retrieval_precision: "contextual_precision",
		format_compliance: "formatCompliance",
		formatcompliance: "formatCompliance",
		task_accuracy: "task_success_rate",
		policy_accuracy: "label_match",
		execution_accuracy: "accuracy",
		numerical_accuracy: "accuracy",
		recall_at_k: "recall_at_5",
		ndcg: "ndcg_at_5",
		ndcg_at_k: "ndcg_at_5",
	};
	const mapped = aliases[normalized] ?? metric;
	if (normalized === "precision" || normalized === "recall" || normalized === "f1") {
		if (family === "safety") return "label_match";
		if (family === "rag") return normalized === "precision" ? "contextual_precision" : "contextual_recall";
		return null;
	}
	if (normalized === "falsepositiverate" || normalized === "false_positive_rate") {
		return family === "safety" ? "label_match" : null;
	}
	for (const known of AVAILABLE_METRICS) {
		if (known.toLowerCase() === mapped.toLowerCase()) return known;
	}
	return null;
}

function uniqueMetrics(metrics: Array<string | null>, family?: DatasetFamily, samples?: GoldenDatasetSample[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	const allowRetriever = samples ? retrieverMetricsAvailable(samples) : false;
	for (const metric of metrics) {
		if (!metric) continue;
		const mapped = mapToKnownMetric(metric, family);
		if (!mapped || seen.has(mapped.toLowerCase())) continue;
		if (family === "rag" && (mapped === "accuracy" || mapped === "completeness")) continue;
		if (RETRIEVER_METRICS.has(mapped) && !allowRetriever) continue;
		seen.add(mapped.toLowerCase());
		if (AVAILABLE_METRICS_SET.has(mapped as (typeof AVAILABLE_METRICS)[number])) {
			out.push(mapped);
		}
	}
	return out;
}

function hasReference(sample: GoldenDatasetSample): boolean {
	const presented = presentSample(sample);
	return Boolean(presented.reference?.trim());
}

/** Answers here can be right in many wordings, so a judge checks what they say. */
const JUDGED_TASK_TYPES: ReadonlySet<string | undefined> = new Set<DatasetTaskType>(["question_answering", "summarization"]);

export function metricPackForFamily(family: DatasetFamily, samples: GoldenDatasetSample[] = [], taskType?: string): string[] {
	switch (family) {
		case "rag": {
			const pack = ["faithfulness"];
			if (samples.length === 0 || samples.some(hasReference)) pack.push("factual_correctness");
			else pack.push("answer_relevancy");
			if (samples.some((sample) => sample.answerable !== undefined)) pack.push("abstention");
			return pack;
		}
		case "agent":
			return ["task_success_rate", "tool_accuracy"];
		case "conversation":
			return ["accuracy"];
		case "safety":
			return ["label_match"];
		case "retrieval":
			return ["recall_at_5", "mrr", "ndcg_at_5"];
		default:
			if (JUDGED_TASK_TYPES.has(taskType) && samples.some(hasReference)) return ["factual_correctness"];
			return ["accuracy", "completeness"];
	}
}

function familyOf(samples: GoldenDatasetSample[] | undefined, sampleId?: string): DatasetFamily | undefined {
	if (sampleId) {
		const scenario = BENCHMARK_SCENARIO_SEEDS.find((item) => item.id === sampleId);
		if (scenario) return datasetFamilyForScenarioCategory(scenario.category);
	}
	if (!samples?.length) return undefined;
	try {
		return profileSamples(samples).family;
	} catch {
		return undefined;
	}
}

function metricsFromSampleCatalog(sampleId: string, samples?: GoldenDatasetSample[]): string[] {
	const entry = getCatalogEntry(sampleId);
	const scenario = BENCHMARK_SCENARIO_SEEDS.find((item) => item.id === sampleId);
	const family = scenario ? datasetFamilyForScenarioCategory(scenario.category) : undefined;
	const pack = family ? metricPackForFamily(family, samples ?? []) : [];
	const fromCatalog = entry?.evaluationCriteria ?? [];
	const fromScenario = scenario?.evalMetrics ?? [];
	return uniqueMetrics([...pack, ...fromCatalog, ...fromScenario], family, samples);
}

function metricsFromRowTags(samples: GoldenDatasetSample[], family?: DatasetFamily): string[] {
	const collected: string[] = [];
	for (const row of samples) {
		for (const tag of row.tags) {
			collected.push(tag);
			if (collected.length >= MAX_ROW_CRITERIA_METRICS * 2) break;
		}
	}
	return uniqueMetrics(collected, family, samples).slice(0, MAX_ROW_CRITERIA_METRICS);
}

/**
 * Suggest benchmark metrics from the dataset family.
 * Custom datasets without a recognized family or metric-like tags return [].
 */
export function inferSuggestedMetrics(
	dataset: DatasetMetricsInput,
	versionSamples?: GoldenDatasetSample[],
): string[] {
	if (dataset.taskType === "field_extraction" && dataset.fieldSchema?.length) {
		const lists = dataset.fieldSchema.some((field) => field.type === "list");
		return lists ? ["field_accuracy", "line_item_f1", "formatCompliance"] : ["field_accuracy", "formatCompliance"];
	}
	if (taskTypeUsesCriteria(dataset.taskType as DatasetTaskType | undefined)) {
		return criteriaMetrics(versionSamples);
	}
	if (versionSamples?.length && versionSamples.every((sample) =>
		sample.kind === "structured_output" && sample.expected.type === "equals"
		&& parseTicketRoutingOutput(sample.expected.value) !== null
	)) {
		return [...TICKET_ROUTING_METRIC_IDS];
	}
	const family = familyOf(versionSamples, dataset.sampleId);
	if (dataset.isSample && dataset.sampleId) {
		return metricsFromSampleCatalog(dataset.sampleId, versionSamples);
	}
	if (family) {
		const pack = metricPackForFamily(family, versionSamples ?? [], dataset.taskType);
		const fromRows = versionSamples?.length ? metricsFromRowTags(versionSamples, family) : [];
		return uniqueMetrics([...pack, ...fromRows], family, versionSamples);
	}
	if (versionSamples?.length) {
		const fromRows = metricsFromRowTags(versionSamples);
		if (fromRows.length > 0) return fromRows;
	}
	return [];
}

export function metricsForDispatch(metrics: string[], samples: GoldenDatasetSample[]): string[] {
	const dispatched = retrieverMetricsAvailable(samples)
		? metrics
		: metrics.filter((metric) => !RETRIEVER_METRICS.has(metric));
	if (samples.length === 0 || samples.some((sample) => sample.kind === "agent")) return dispatched;

	// Older saved configurations can include tool metrics on output-only datasets.
	const outputMetrics = dispatched.filter((metric) => !TOOL_METRICS.has(metric));
	return outputMetrics.length > 0 ? outputMetrics : dispatched;
}
