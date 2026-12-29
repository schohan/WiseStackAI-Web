/** What a dataset version holds and can be scored on, read before a benchmark runs on it. */
import { retrieverMetricsAvailable } from "../../golden-datasets/workflows/datasets/dataset-profile";
import type { GoldenDatasetCaseKind, GoldenDatasetSample } from "../../golden-datasets/workflows/datasets/golden-dataset.schema";
import type { DatasetRunFacts } from "../workflows/runs/dataset-run-facts";
import { casesNeedImages } from "./benchmark-creation-steps";
import { metricChoices } from "./dataset-scores";

export interface DatasetFacts {
	suggestedMetrics: string[];
	/** What a run can score and fill, for all its cases and for a quick check. */
	run: DatasetRunFacts | null;
	taskKinds: GoldenDatasetCaseKind[];
	reviewed: boolean;
	warnings: string[];
	includeRetrieverMetrics: boolean;
	/** The cases send images, so every model must read them. */
	needsImages: boolean;
}

interface FactsReply {
	suggestedMetrics?: string[];
	run?: DatasetRunFacts;
	samples?: GoldenDatasetSample[];
	metadata?: { warnings?: string[]; reviewStatus?: string };
}

/** Before a dataset's facts are read. */
export const NO_DATASET_FACTS: DatasetFacts = {
	suggestedMetrics: [], run: null, taskKinds: [], reviewed: true, warnings: [], includeRetrieverMetrics: false, needsImages: false,
};

/** Throws when either part can't be read. */
export async function fetchDatasetFacts(orgId: string, datasetId: string, version: number): Promise<DatasetFacts> {
	const base = `/api/orgs/${orgId}/datasets/${datasetId}`;
	const [suggestions, cases] = await Promise.all(
		[`${base}/suggested-metrics?version=${version}`, `${base}/versions?version=${version}&limit=100`].map(async (url) => {
			const res = await fetch(url);
			if (!res.ok) throw new Error("Could not read the dataset");
			return (await res.json()) as FactsReply;
		}),
	);
	const samples = cases.samples ?? [];
	const run = suggestions.run ?? null;
	return {
		suggestedMetrics: suggestions.suggestedMetrics ?? [],
		run,
		taskKinds: [...new Set(samples.map((sample) => sample.kind).filter((kind): kind is GoldenDatasetCaseKind => !!kind))],
		reviewed: cases.metadata?.reviewStatus !== "unreviewed",
		warnings: (cases.metadata?.warnings ?? []).filter((warning) => !warning.includes("has not been reviewed")),
		includeRetrieverMetrics: retrieverMetricsAvailable(samples),
		needsImages: run ? run.all.withImages > 0 : casesNeedImages(samples),
	};
}

/** The scores the dataset can give: those it suggests, and every one offered for it. */
export function scorableMetrics(facts: DatasetFacts): { suggested: string[]; choices: string[] } {
	const scorable = (metric: string) => !facts.run?.all.blockedMetrics[metric];
	return {
		suggested: facts.suggestedMetrics.filter(scorable),
		choices: metricChoices(facts.suggestedMetrics, facts.taskKinds, facts.includeRetrieverMetrics).filter(scorable),
	};
}

/** Throws when it can't be saved. */
export async function saveDatasetReviewed(orgId: string, datasetId: string): Promise<void> {
	const res = await fetch(`/api/orgs/${orgId}/datasets/${datasetId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ reviewStatus: "reviewed" }),
	});
	if (!res.ok) throw new Error("Could not mark the dataset reviewed.");
}
