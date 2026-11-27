import type {
	GoldenDatasetCaseKind,
	GoldenDatasetSample,
	JsonValue,
} from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

export type Sample = GoldenDatasetSample;
export type { GoldenDatasetCaseKind, JsonValue };

export type DatasetScope = "org" | "team" | "evaluation";
export type IntakeMode = "import" | "documents" | "contexts";

export interface Team {
	_id: string;
	name: string;
}

export interface IntakeMetadata {
	name: string;
	description: string;
	scope: DatasetScope;
	selectedTeamId: string;
}
