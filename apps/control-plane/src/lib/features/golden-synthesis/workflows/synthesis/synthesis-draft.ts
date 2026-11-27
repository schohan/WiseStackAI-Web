import type { GoldenDraftSample } from "../../../../modules/cross-service-contracts/golden-synthesis-result";
import type { RunModelSnapshot } from "../../../../modules/platform-models/run-model";
import type {
  GoldenDatasetSample,
  JsonObject,
} from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";

export interface LegacySynthesisDraft {
  input: string;
  expectedOutput: string;
  context?: string[];
  sourceFile?: string;
  evaluationCriteria?: string[];
  synthesisMetadata?: JsonObject;
}

export function synthesisMetadataFor(
  jobId: string,
  provider: string,
  model: RunModelSnapshot | undefined,
  generatedAt = new Date().toISOString(),
): JsonObject {
  return {
    provider,
    jobId,
    generatedAt,
    ...(model?.requestedInferenceId ? { inferenceId: model.requestedInferenceId } : {}),
    ...(model?.displayName ? { displayName: model.displayName } : {}),
    ...(model ? { runner: model.runner } : {}),
  };
}

export function normalizeSynthesisDraft(
  draft: GoldenDatasetSample | LegacySynthesisDraft,
  id: string,
): GoldenDatasetSample {
  if ("expected" in draft) return draft;
  return {
    id,
    kind: "text_generation",
    input: draft.input,
    expected: { type: "equals", value: draft.expectedOutput },
    environment: {},
    metadata: {
      ...(draft.evaluationCriteria ? { evaluationCriteria: draft.evaluationCriteria } : {}),
      ...(draft.synthesisMetadata ? { synthesis: draft.synthesisMetadata } : {}),
    },
    tags: [],
    ...(draft.context ? { context: draft.context, referenceContexts: draft.context } : {}),
    ...(draft.sourceFile?.trim() ? { sourceFile: draft.sourceFile } : {}),
  };
}

export function mapSynthesisDraft(
  draft: GoldenDraftSample,
  id: string,
  synthesisMetadata: JsonObject,
): GoldenDatasetSample {
  return normalizeSynthesisDraft({
    input: draft.input,
    expectedOutput: draft.expected_output,
    context: draft.context,
    sourceFile: draft.source_file,
    evaluationCriteria: draft.evaluation_criteria,
    synthesisMetadata,
  }, id);
}
