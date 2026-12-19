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
	/** Files sent with the prompt. They stay with its case. */
	files?: GoldenDatasetSample["files"];
	/** What the model picked in the comparison answered. Offered as the expected answer, never filled in. */
	answer?: { text: string; modelName: string };
	/** The comparison the prompt comes from. */
	matchId?: string;
	datasetName?: string;
	/** Names this project's datasets already have. */
	takenNames?: string[];
	taskType?: DatasetTaskType;
}
