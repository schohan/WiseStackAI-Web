import type { DatasetField } from "../../../../dataset-task-types";
import type { GoldenDraftSample } from "../../../../modules/cross-service-contracts/golden-synthesis-result";
import type {
  GoldenDatasetSample,
  JsonObject,
  JsonValue,
} from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";

/** Most document images one batch can pre-fill. */
export const IMAGE_PREFILL_MAX = 50;

function listOf(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * The instruction new cases ask of benchmarked models. It reuses the dataset's own wording when
 * its cases already share one, so the new cases read like the old ones.
 */
export function extractionPromptFor(fields: DatasetField[], existingInputs: unknown[] = []): string {
  const first = existingInputs.find((input): input is string => typeof input === "string" && input.trim() !== "");
  if (first) return first;
  const names = fields.map((field) => field.name.replace(/_/g, " "));
  return `Extract the ${listOf(names)} from this document. Return JSON with the keys ${fields.map((field) => field.name).join(", ")}.`;
}

/**
 * A field extraction case from a pre-filled image draft. The values are the model's reading of
 * the image, so the case starts unreviewed and a person checks it on the labelling screen.
 */
export function imageDraftSample(
  draft: GoldenDraftSample,
  id: string,
  file: { fileId: string; name: string; mimeType: string },
  synthesisMetadata: JsonObject,
): GoldenDatasetSample {
  return {
    id,
    kind: "structured_output",
    input: draft.input,
    expected: { type: "equals", value: (draft.extracted_fields ?? {}) as JsonValue },
    environment: {},
    metadata: { synthesis: synthesisMetadata },
    tags: [],
    files: [file],
    reviewed: false,
    ...(draft.source_file?.trim() ? { sourceFile: draft.source_file } : {}),
  };
}
