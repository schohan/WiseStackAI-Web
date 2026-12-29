import type { DatasetTaskType } from "../../lib/dataset-task-types";

export type DatasetAddIntent = "upload" | "generate" | "templates";

/** The ways to add a dataset, in the order offered. */
export const DATASET_ADD_OPTIONS = [
	{ intent: "upload", label: "Upload a file", description: "CSV, JSON or JSONL with an input and an expected answer on each row." },
	{ intent: "generate", label: "Generate from documents", description: "A model drafts questions and answers from your documents. You review them." },
	{ intent: "templates", label: "Start from a template", description: "A ready-made set of records to try benchmarks with." },
] as const satisfies readonly { intent: DatasetAddIntent; label: string; description: string }[];

export interface DatasetDisplay {
	_id: string;
	name: string;
	projectId?: string;
	currentVersion: number;
	versions: Array<{
		version: number;
		sampleCount: number;
		status?: "ready" | "processing" | "error";
		/** PII scan status; absent when the version predates scanning. */
		piiStatus?: "clean" | "findings" | "masked" | "acknowledged";
		createdAt?: string;
	}>;
	isSample?: boolean;
	/** Catalog sample id; equals the scenario id for scenario samples. */
	sampleId?: string;
	/** What the dataset tests (document_qa, classification, …). */
	taskType?: DatasetTaskType;
	/** Cases send images or PDF pages, so only models that read images can run them. */
	hasImages?: boolean;
	/** Live benchmarks set to this dataset. Sent with a project's list. */
	usedBy?: number;
}

export function readyDatasetVersions(dataset: DatasetDisplay) {
	return dataset.versions
		.filter((version) => !version.status || version.status === "ready")
		.sort((a, b) => b.version - a.version);
}

export function selectReadyDatasetVersion(dataset: DatasetDisplay, version?: number) {
	const ready = readyDatasetVersions(dataset);
	return version === undefined ? ready[0] : ready.find((item) => item.version === version);
}
