import type { ObjectId } from "mongodb";
import type { RunModelSnapshot } from "../../../../modules/platform-models/run-model";
import type { DatasetScope } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import type { GoldenDatasetSample } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import type { LegacySynthesisDraft } from "./synthesis-draft";
import type { SynthesisStatus } from "../../../../modules/cross-service-contracts/golden-synthesis-status";

export const DATASET_SOURCE_DOCUMENTS_COLLECTION = "datasetSourceDocuments";
export const GOLDEN_SYNTHESIS_JOBS_COLLECTION = "goldenSynthesisJobs";

export type StorageProvider = "local" | "s3" | "gcs";
export type SourceDocumentStatus = "uploaded" | "parsed" | "error";
export type SynthesisMode = "from_contexts" | "from_documents";
export type SynthesisProvider = "deepeval";
export type SynthesisJobStatus =
  | SynthesisStatus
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
  createdAt: Date;
  updatedAt: Date;
}

export interface GoldenSynthesisOptions {
  maxGoldensPerContext: number;
  includeExpectedOutput: boolean;
  singleTurn: boolean;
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
  documentIds?: ObjectId[];
  draftSamples: Array<GoldenDatasetSample | LegacySynthesisDraft>;
  progress: number;
  errorMessage?: string;
  creditsEstimated: number;
  creditsCharged: number;
  /** Dataset metadata for commit */
  datasetName?: string;
  datasetDescription?: string;
  datasetScope?: DatasetScope;
  presetId?: ObjectId;
  evaluationId?: ObjectId | null;
  projectId?: ObjectId;
  resultDatasetId?: ObjectId;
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
  name: string;
  description?: string;
  scope: DatasetScope;
  teamId?: string | null;
  presetId?: string;
  evaluationId?: string;
  projectId?: string;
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
};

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
