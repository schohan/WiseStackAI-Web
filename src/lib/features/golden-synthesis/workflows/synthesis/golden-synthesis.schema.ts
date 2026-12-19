import type { ObjectId } from "mongodb";
import type { RunModelSnapshot } from "../../../../modules/platform-models/run-model";
import type { DatasetField, DatasetTaskType } from "../../../../dataset-task-types";
import type { GoldenDatasetSample } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import type { LegacySynthesisDraft } from "./synthesis-draft";

export const DATASET_SOURCE_DOCUMENTS_COLLECTION = "datasetSourceDocuments";
export const GOLDEN_SYNTHESIS_JOBS_COLLECTION = "goldenSynthesisJobs";

export type StorageProvider = "local" | "s3";
/** "expired": removed from storage under the organisation's file retention setting. */
export type SourceDocumentStatus = "uploaded" | "parsed" | "error" | "expired";
/**
 * "from_images": a vision model pre-fills field extraction cases from document images.
 * "draft_criteria": the model turns a plain-words description of a good answer into pass/fail
 * criteria for a dataset. It makes no cases, is never committed, and costs no credits.
 * "draft_cases": the model writes a few starter cases from one example prompt. The user edits them
 * and saves them as a dataset, so the job is never committed and costs no credits.
 */
export type SynthesisMode = "from_contexts" | "from_documents" | "from_images" | "draft_criteria" | "draft_cases";

/** Modes whose drafts are edited in place and never committed. */
export const DRAFT_ONLY_SYNTHESIS_MODES: readonly SynthesisMode[] = ["draft_criteria", "draft_cases"];

/** Longest example prompt, and context, a case draft accepts. */
export const CASE_PROMPT_MAX = 20000;
export const CASE_CONTEXT_MAX = 40000;
/** Most cases one case draft writes. */
export const CASE_DRAFT_MAX = 5;
/** Inputs a case draft is told not to repeat, and how much of each it reads. */
export const CASE_EXISTING_MAX = 50;
export const CASE_EXISTING_CHARS = 500;

/** Longest description of a good answer a criteria draft accepts. */
export const CRITERIA_DESCRIPTION_MAX = 2000;
export type SynthesisProvider = "deepeval";
export type SynthesisJobStatus =
  | "queued"
  | "parsing"
  | "generating"
  | "ready_for_review"
  | "failed"
  | "cancelled"
  | "committed";

export interface DatasetSourceDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId | null;
  createdBy: ObjectId;
  datasetId?: ObjectId;
  synthesisJobId?: ObjectId;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: StorageProvider;
  storageKey: string;
  status: SourceDocumentStatus;
  /** "case_file": an image or PDF attached to a test case or Quick Compare. Absent for synthesis sources. */
  purpose?: "case_file";
  createdAt: Date;
  updatedAt: Date;
}

export interface GoldenSynthesisOptions {
  maxGoldensPerContext: number;
  includeExpectedOutput: boolean;
  singleTurn: boolean;
  /** Document Q&A: chunks per case, the answer chunk(s) among distractors (5 to 10). */
  contextChunks: number;
  /** Document Q&A: share of cases whose chunks do not hold the answer (0 to 0.5). */
  unanswerableShare: number;
  /** Document Q&A: share of cases that need two chunks (0 to 0.5). */
  multiHopShare: number;
}

export interface GoldenSynthesisJobDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId | null;
  createdBy: ObjectId;
  status: SynthesisJobStatus;
  provider: SynthesisProvider;
  /** Model requested for this job, and whether the runner called it. */
  model?: RunModelSnapshot;
  mode: SynthesisMode;
  options: GoldenSynthesisOptions;
  contexts?: string[][];
  /** Personal data found in pasted contexts (counts only), shown as a warning on the job. */
  contextPii?: Partial<Record<import("../../../golden-datasets/workflows/datasets/pii-scan").PiiType, number>>;
  documentIds?: ObjectId[];
  draftSamples: Array<GoldenDatasetSample | LegacySynthesisDraft>;
  progress: number;
  errorMessage?: string;
  creditsEstimated: number;
  creditsCharged: number;
  /** Dataset metadata for commit */
  datasetName?: string;
  datasetDescription?: string;
  /** Project the committed dataset belongs to. */
  projectId?: ObjectId;
  /** Questions the person removed while checking. They stay in `draftSamples` so they can be put back. */
  removedIds?: string[];
  /** Goes up with each change made while checking, so two open pages can't overwrite each other. */
  reviewRevision?: number;
  resultDatasetId?: ObjectId;
  /** The dataset version the cases were saved in. */
  resultVersion?: number;
  /** Set while the drafts are being saved, so two saves can't both charge. */
  savingAt?: Date;
  /** from_images: the extraction dataset the pre-filled cases are added to. */
  targetDatasetId?: ObjectId;
  fieldSchema?: DatasetField[];
  extractionPrompt?: string;
  /** draft_criteria: the user's description of a good answer, and what the dataset tests. */
  criteriaDescription?: string;
  taskLabel?: string;
  /** draft_criteria: the drafted criteria, for the user to edit before saving them on a dataset. */
  draftCriteria?: string[];
  /** draft_cases: the example prompt, its shared context, and how many cases to write. */
  casePrompt?: string;
  caseContext?: string;
  caseCount?: number;
  /** draft_cases: inputs the dataset already has, so the model writes different ones. */
  caseExisting?: string[];
  executionJobId?: string;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
}

export interface CreateSynthesisJobInput {
  mode: SynthesisMode;
  provider?: SynthesisProvider;
  options?: Partial<GoldenSynthesisOptions>;
  contexts?: string[][];
  documentIds?: string[];
  /** from_images: case file ids of the document images. */
  fileIds?: string[];
  /** from_images: the field extraction dataset to add the cases to. */
  datasetId?: string;
  /** draft_criteria: what a good answer does, in the user's words. */
  criteriaDescription?: string;
  /** draft_criteria and draft_cases: what the dataset tests, for the drafting prompt. */
  taskType?: DatasetTaskType;
  /** draft_cases: the example prompt the cases follow, its context, and how many to write. */
  casePrompt?: string;
  caseContext?: string;
  caseCount?: number;
  /** draft_cases: inputs already written, not to be repeated. */
  caseExisting?: string[];
  name: string;
  /** Start even when a dataset already has this name; it can be changed while checking the questions. */
  allowTakenName?: boolean;
  description?: string;
  teamId?: string | null;
  projectId: string;
}

export class SynthesisJobNotFoundError extends Error {
  constructor(id: string) {
    super(`Synthesis job "${id}" not found`);
    this.name = "SynthesisJobNotFoundError";
  }
}

export class SourceDocumentNotFoundError extends Error {
  constructor(id: string) {
    super(`Source document "${id}" not found`);
    this.name = "SourceDocumentNotFoundError";
  }
}

export class SynthesisJobInvalidStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SynthesisJobInvalidStateError";
  }
}

/** The questions were changed somewhere else since this page loaded them. */
export class SynthesisReviewConflictError extends Error {
  constructor() {
    super("These questions were changed in another tab or by someone else.");
    this.name = "SynthesisReviewConflictError";
  }
}

export class DocumentUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentUploadError";
  }
}

export const DEFAULT_SYNTHESIS_OPTIONS: GoldenSynthesisOptions = {
  maxGoldensPerContext: 2,
  includeExpectedOutput: true,
  singleTurn: true,
  contextChunks: 6,
  unanswerableShare: 0.15,
  multiHopShare: 0.2,
};

function clamp(value: unknown, min: number, max: number): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : undefined;
}

/** Options from a request body. Unknown or invalid values fall back to the defaults. */
export function parseSynthesisOptions(raw: unknown): Partial<GoldenSynthesisOptions> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const body = raw as Record<string, unknown>;
  const picked: Partial<GoldenSynthesisOptions> = {
    maxGoldensPerContext: clamp(body.maxGoldensPerContext, 1, 20),
    includeExpectedOutput: typeof body.includeExpectedOutput === "boolean" ? body.includeExpectedOutput : undefined,
    singleTurn: true,
    contextChunks: clamp(body.contextChunks, 5, 10),
    unanswerableShare: clamp(body.unanswerableShare, 0, 0.5),
    multiHopShare: clamp(body.multiHopShare, 0, 0.5),
  };
  if (picked.maxGoldensPerContext !== undefined) picked.maxGoldensPerContext = Math.round(picked.maxGoldensPerContext);
  if (picked.contextChunks !== undefined) picked.contextChunks = Math.round(picked.contextChunks);
  return Object.fromEntries(Object.entries(picked).filter(([, value]) => value !== undefined));
}

export const ALLOWED_DOCUMENT_EXTENSIONS = [".pdf", ".txt", ".md", ".docx"] as const;

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "text/plain",
  "text/markdown",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/octet-stream",
] as const;

export function isAllowedDocumentUpload(fileName: string, mimeType: string): boolean {
  const ext = fileName.includes(".") ? `.${fileName.split(".").pop()?.toLowerCase()}` : "";
  if (ALLOWED_DOCUMENT_EXTENSIONS.includes(ext as (typeof ALLOWED_DOCUMENT_EXTENSIONS)[number])) {
    return true;
  }
  return ALLOWED_DOCUMENT_MIME_TYPES.includes(
    mimeType as (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number],
  );
}
