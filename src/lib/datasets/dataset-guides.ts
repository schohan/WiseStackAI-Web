export type DatasetGuideId =
	| "list"
	| "samples"
	| "detail"
	| "import"
	| "documents"
	| "contexts"
	| "synthesis-review"
	| "new-version";

export interface DatasetGuideMeta {
	title: string;
	subtitle: string;
}

export const DATASET_GUIDE_META: Record<DatasetGuideId, DatasetGuideMeta> = {
	list: {
		title: "Workspace datasets",
		subtitle: "Golden datasets linked to this workspace for model evaluations.",
	},
	samples: {
		title: "Browse sample datasets",
		subtitle: "Import ready-made golden datasets to try evaluations quickly.",
	},
	detail: {
		title: "Dataset details",
		subtitle: "Inspect versions, samples, and manage your golden dataset.",
	},
	import: {
		title: "Import a golden dataset",
		subtitle: "Upload JSON, CSV, or JSONL with input and expected output pairs.",
	},
	documents: {
		title: "Generate from documents",
		subtitle: "Upload source files and synthesize draft golden rows automatically.",
	},
	contexts: {
		title: "Generate from contexts",
		subtitle: "Paste themed text chunks and synthesize draft golden rows.",
	},
	"synthesis-review": {
		title: "Review generated goldens",
		subtitle: "Edit draft rows before saving them to your dataset.",
	},
	"new-version": {
		title: "Upload a new version",
		subtitle: "Replace or extend samples for an existing golden dataset.",
	},
};
