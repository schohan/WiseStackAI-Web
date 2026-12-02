export type DatasetAddIntent = "upload" | "generate" | "templates";

export interface DatasetDisplay {
	_id: string;
	name: string;
	scope?: "org" | "team" | "benchmark";
	teamId: string | null;
	currentVersion: number;
	versions: Array<{
		version: number;
		sampleCount: number;
		status?: "ready" | "processing" | "error";
		/** PII scan status; absent when the version predates scanning. */
		piiStatus?: "clean" | "findings" | "masked" | "acknowledged";
	}>;
	isSample?: boolean;
	/** Catalog sample id; equals the scenario id for scenario samples. */
	sampleId?: string;
	/** What the dataset tests (document_qa, classification, …). */
	taskType?: string;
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

export function datasetScopeLabel(dataset: DatasetDisplay, teams: Array<{ _id: string; name: string }>) {
	if (dataset.scope === "benchmark") return "Benchmark";
	if (dataset.scope === "org" || !dataset.teamId) return "Organization";
	return teams.find((team) => team._id === dataset.teamId)?.name ?? "Team";
}
