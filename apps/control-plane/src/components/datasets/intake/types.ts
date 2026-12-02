import type {
	GoldenDatasetCaseKind,
	GoldenDatasetSample,
	JsonValue,
} from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

export type Sample = GoldenDatasetSample;
export type { GoldenDatasetCaseKind, JsonValue };

export type IntakeMode = "import" | "documents" | "contexts";
