import { type Db, ObjectId } from "mongodb";
import { suggestFieldSchema, type DatasetTaskType } from "../../../../dataset-task-types";
import { GoldenDatasetService } from "../../../golden-datasets/workflows/datasets/golden-dataset.service";
import {
  DatasetFormatError,
  type GoldenDatasetDocument,
  type GoldenDatasetSample,
  type JsonValue,
} from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import type { QuickCompareDocument } from "./quick-compare.schema";

/** Datasets a Quick Compare can seed: questions about an image, or fields read from a document. */
export const SAVE_AS_CASE_TASK_TYPES = ["image_qa", "field_extraction"] as const;
export type SaveAsCaseTaskType = (typeof SAVE_AS_CASE_TASK_TYPES)[number];

export interface SaveAsCaseInput {
  /** The expected answer: usually the best model's output, as the user corrected it. */
  reference: string;
  /** Append to this dataset, or create a new one named `newDatasetName`. */
  datasetId?: string;
  newDatasetName?: string;
  taskType: SaveAsCaseTaskType;
}

export class SaveAsCaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SaveAsCaseError";
  }
}

/** The test case a Quick Compare becomes: its prompt, attached file and reference answer. */
export function quickCompareCase(
  trial: Pick<QuickCompareDocument, "_id" | "prompt" | "attachment" | "runs">,
  reference: string,
  taskType: SaveAsCaseTaskType,
): GoldenDatasetSample {
  const answer = reference.trim();
  if (!answer) throw new SaveAsCaseError("Write the expected answer before saving.");
  let value: JsonValue = answer;
  if (taskType === "field_extraction") {
    try {
      const parsed = JSON.parse(answer) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      value = parsed as JsonValue;
    } catch {
      throw new SaveAsCaseError("For an extraction dataset, the expected answer must be a JSON object of fields.");
    }
  }
  return {
    id: `qc-${trial._id.toString()}-${(trial.runs?.length ?? 0) + 1}`,
    kind: taskType === "field_extraction" ? "structured_output" : "text_generation",
    input: trial.prompt,
    expected: { type: "equals", value },
    environment: {},
    metadata: { quickCompareId: trial._id.toString() },
    tags: ["quick-compare"],
    ...(taskType === "image_qa" ? { reference: answer } : {}),
    ...(trial.attachment ? { files: [trial.attachment] } : {}),
  };
}

export async function saveQuickCompareAsCase(
  db: Db,
  orgId: ObjectId,
  trial: QuickCompareDocument,
  input: SaveAsCaseInput,
  ctx: { actorId: ObjectId; headers: Headers },
): Promise<GoldenDatasetDocument> {
  const sample = quickCompareCase(trial, input.reference, input.taskType);
  const service = new GoldenDatasetService(db, orgId);
  if (input.datasetId) {
    if (!ObjectId.isValid(input.datasetId)) throw new SaveAsCaseError("Pick a dataset.");
    const dataset = await service.getDataset(new ObjectId(input.datasetId));
    if (!dataset) throw new SaveAsCaseError("That dataset was not found.");
    if (dataset.taskType && dataset.taskType !== input.taskType) {
      throw new SaveAsCaseError("That dataset tests something else. Pick a dataset of the same kind or create one.");
    }
    try {
      return await service.appendSamples(dataset._id, [sample], ctx);
    } catch (err) {
      if (err instanceof DatasetFormatError) throw new SaveAsCaseError("This Quick Compare run is already saved in that dataset.");
      throw err;
    }
  }
  const name = input.newDatasetName?.trim();
  if (!name) throw new SaveAsCaseError("Name the new dataset.");
  const taskType: DatasetTaskType = input.taskType;
  return service.createDataset(
    {
      scope: trial.teamId ? "team" : "org",
      teamId: trial.teamId?.toString() ?? null,
      name,
      format: "json",
      taskType,
      // Extraction datasets score field by field; start from the fields in the expected answer.
      ...(taskType === "field_extraction" ? { fieldSchema: suggestFieldSchema([sample]) } : {}),
    },
    [sample],
    ctx,
  );
}
