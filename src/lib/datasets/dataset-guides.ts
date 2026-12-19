export type DatasetGuideId =
	| "list"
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
		title: "Project datasets",
		subtitle: "Golden datasets linked to this project for model benchmarks.",
	},
	detail: {
		title: "Dataset details",
		subtitle: "Inspect versions, samples, and manage your golden dataset.",
	},
	import: {
		title: "Upload a file",
		subtitle: "Questions with the answers you expect.",
	},
	documents: {
		title: "Generate from documents",
		subtitle: "A model writes questions; you check them.",
	},
	contexts: {
		title: "Generate from pasted text",
		subtitle: "A model writes questions; you check them.",
	},
	"synthesis-review": {
		title: "Check the questions",
		subtitle: "Fix or remove them before you save.",
	},
	"new-version": {
		title: "Upload a new version",
		subtitle: "A new file replaces every record; earlier versions stay.",
	},
};
