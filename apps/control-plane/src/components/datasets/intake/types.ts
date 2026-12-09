import type { DatasetTaskType } from "../../../lib/dataset-task-types";
import type {
	GoldenDatasetCaseKind,
	GoldenDatasetSample,
	JsonValue,
} from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

export type Sample = GoldenDatasetSample;
export type { GoldenDatasetCaseKind, JsonValue };

export type IntakeMode = "import" | "documents" | "contexts";

/** A prompt to build cases from, with the defaults the new dataset starts with. */
export interface PromptCaseSource {
	prompt: string;
	context?: string;
	datasetName?: string;
	taskType?: DatasetTaskType;
}
