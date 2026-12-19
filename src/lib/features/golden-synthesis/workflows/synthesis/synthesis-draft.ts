import type { RunModelSnapshot } from "../../../../modules/platform-models/run-model";
import type {
  DatasetQuestionType,
  GoldenDatasetSample,
  JsonObject,
} from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";

/** One draft row a synthesis run produces, before it becomes a dataset case. */
export interface SynthesisDraft {
  input: string;
  expectedOutput: string;
  context?: string[];
  sourceFile?: string;
  questionType?: DatasetQuestionType;
  answerable?: boolean;
  /** Indexes into `context` of the chunks that hold the answer. */
  answerChunks?: number[];
  /** from_images: the source document the fields were read from, and the values read. */
  documentId?: string;
  extractedFields?: Record<string, unknown>;
  /** from_images: the model couldn't read this image, so its fields are empty. */
  unread?: boolean;
}

export interface LegacySynthesisDraft {
  input: string;
  expectedOutput: string;
  context?: string[];
  sourceFile?: string;
  evaluationCriteria?: string[];
  synthesisMetadata?: JsonObject;
  /** Document Q&A drafts carry these; their context is the answer chunk(s) among distractors. */
  questionType?: DatasetQuestionType;
  answerable?: boolean;
  /** Indexes into `context` of the chunks that hold the answer. */
  answerChunks?: number[];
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
  const documentQa = draft.questionType !== undefined && Array.isArray(draft.context);
  if (documentQa) {
    const context = draft.context ?? [];
    const gold = (draft.answerChunks ?? []).filter((i) => i >= 0 && i < context.length).map((i) => context[i]);
    return {
      id,
      kind: "rag",
      input: draft.input,
      expected: { type: "equals", value: draft.expectedOutput },
      environment: {},
      metadata: draft.synthesisMetadata ? { synthesis: draft.synthesisMetadata } : {},
      tags: [],
      context,
      ...(gold.length > 0 ? { referenceContexts: gold } : {}),
      ...(draft.expectedOutput.trim() ? { reference: draft.expectedOutput } : {}),
      answerable: draft.answerable ?? true,
      questionType: draft.questionType,
      ...(draft.sourceFile?.trim() ? { sourceFile: draft.sourceFile } : {}),
    };
  }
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
  draft: SynthesisDraft,
  id: string,
  synthesisMetadata: JsonObject,
): GoldenDatasetSample {
  return normalizeSynthesisDraft({
    input: draft.input,
    expectedOutput: draft.expectedOutput,
    context: draft.context,
    sourceFile: draft.sourceFile,
    synthesisMetadata,
    questionType: draft.questionType,
    answerable: draft.answerable,
    answerChunks: draft.answerChunks,
  }, id);
}
