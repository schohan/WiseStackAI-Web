import { isDatasetTaskType, taskTypeForFamily, type DatasetTaskType } from "../dataset-task-types";
import { datasetFamilyForScenarioCategory } from "../modules/benchmark-scenarios/scenario-capability-match";
import type { BenchmarkScenarioSummary } from "./types";

/** Dataset fields that say what a dataset tests. */
export interface DatasetFitFields {
	sampleId?: string;
	taskType?: string;
}

type FitScenario = Pick<BenchmarkScenarioSummary, "id" | "category" | "datasetTaskTypes">;

/**
 * A dataset fits a scenario when it is that scenario's sample, its task type is one the scenario
 * names, or the one the scenario's category implies (RAG → document Q&A, Safety → classification).
 */
export function datasetFitsScenario(
	dataset: DatasetFitFields,
	scenario: FitScenario | null | undefined,
): boolean {
	if (!scenario) return false;
	if (dataset.sampleId && dataset.sampleId === scenario.id) return true;
	if (dataset.taskType && scenario.datasetTaskTypes?.includes(dataset.taskType)) return true;
	const taskType = taskTypeForFamily(datasetFamilyForScenarioCategory(scenario.category));
	return !!taskType && dataset.taskType === taskType;
}

/** The task type a new dataset for this scenario most likely has: the first it names, else its category's. */
export function scenarioTaskType(scenario: FitScenario | null | undefined): DatasetTaskType | undefined {
	if (!scenario) return undefined;
	const named = scenario.datasetTaskTypes?.find(isDatasetTaskType);
	return named ?? taskTypeForFamily(datasetFamilyForScenarioCategory(scenario.category));
}

/** Datasets split into those that fit the scenario and the rest, each keeping its order. */
export function splitDatasetsByFit<T extends DatasetFitFields>(
	datasets: T[],
	scenario: FitScenario | null | undefined,
): { fitting: T[]; other: T[] } {
	const fitting: T[] = [];
	const other: T[] = [];
	for (const dataset of datasets) (datasetFitsScenario(dataset, scenario) ? fitting : other).push(dataset);
	return { fitting, other };
}

/**
 * Metrics to start with: those both the scenario and the dataset suggest. Falls back to the
 * dataset's suggestions, since only those are known to work on its cases.
 */
export function preselectMetrics(datasetSuggested: string[], scenarioMetrics: string[] = []): string[] {
	const scenarioSet = new Set(scenarioMetrics);
	const both = datasetSuggested.filter((metric) => scenarioSet.has(metric));
	return both.length > 0 ? both : [...datasetSuggested];
}
