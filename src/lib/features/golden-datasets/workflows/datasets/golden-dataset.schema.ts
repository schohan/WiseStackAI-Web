import type { ObjectId } from "mongodb";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import type { DatasetPiiScan, PiiScanStatus } from "./pii-scan";

// ── Collections ─────────────────────────────────────────────────────

export const GOLDEN_DATASETS_COLLECTION = "goldenDatasets";
export const GOLDEN_DATASET_VERSIONS_COLLECTION = "goldenDatasetVersions";

// ── Status ──────────────────────────────────────────────────────────

export type DatasetStatus = "active" | "archived";
export type DatasetVersionStatus = "processing" | "ready" | "error";
export type DatasetFormat = "json" | "csv" | "jsonl";

/** Where a dataset is visible and who owns it. */

// ── Test-case contract ──────────────────────────────────────────────

/** Values that can be persisted in a dataset without coercion or loss. */
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export interface JsonObject {
  [key: string]: JsonValue;
}

export const GOLDEN_DATASET_CASE_KINDS = [
  "text_generation",
  "chat",
  "rag",
  "structured_output",
  "agent",
  // An embedding model ranks `context.corpus` for `input.query`; `expected.value.relevant_ids` should come first.
  "retrieval",
] as const;
export type GoldenDatasetCaseKind = (typeof GOLDEN_DATASET_CASE_KINDS)[number];

export const DATASET_FAMILIES = [
  "generation",
  "rag",
  "agent",
  "conversation",
  "safety",
  "retrieval",
] as const;
export type DatasetFamily = (typeof DATASET_FAMILIES)[number];

export const DATASET_TURN_MODES = ["single", "multi"] as const;
export type DatasetTurnMode = (typeof DATASET_TURN_MODES)[number];

export const DATASET_SOURCE_DIALECTS = ["wisestack", "deepeval", "ragas", "production_logs"] as const;
export type DatasetSourceDialect = (typeof DATASET_SOURCE_DIALECTS)[number];
/** Import sources the user picks explicitly because their columns overlap other formats. */
export type DatasetImportSource = "production_logs";

export const DATASET_QUESTION_TYPES = [
  "lookup",
  "multi_hop",
  "numeric",
  "conflict",
  "unanswerable",
] as const;
export type DatasetQuestionType = (typeof DATASET_QUESTION_TYPES)[number];

export type DatasetReviewStatus = "reviewed" | "unreviewed";

export interface DatasetToolRef {
  name: string;
  arguments?: JsonObject;
}

export interface DatasetTurn {
  role: string;
  content: string;
}

/** Outputs captured with an imported test case. Ranking runs ignore these and regenerate. */
export interface FrozenObservation {
  response?: string;
  retrievedContexts?: string[];
  toolsCalled?: DatasetToolRef[];
  turns?: DatasetTurn[];
}

export type ExpectedAssertion =
  | { type: "equals"; value: JsonValue }
  | { type: "contains"; value: string | string[] }
  | { type: "matches"; pattern: string; flags?: string }
  | { type: "json_schema"; schema: JsonObject };

export interface GoldenDatasetEnvironment {
  [key: string]: JsonValue;
}

export interface GoldenDatasetMetadata {
  [key: string]: JsonValue;
}

/**
 * A portable, self-contained benchmark test case.
 *
 * IDs are caller-assigned rather than generated during parsing so re-importing
 * a file preserves test-case identity across dataset versions.
 */
export interface GoldenDatasetSample {
  id: string;
  kind: GoldenDatasetCaseKind;
  input: JsonValue;
  /** Optional supporting documents, messages, or tool state. */
  context?: JsonValue;
  expected: ExpectedAssertion;
  environment: GoldenDatasetEnvironment;
  metadata: GoldenDatasetMetadata;
  tags: string[];
  /** Originating document name when the test case was synthesized from a file. */
  sourceFile?: string;
  /** Conversation goal. Present only on multi-turn rows. */
  scenario?: string;
  /** Short reference answer. Ranking uses this when factual correctness is scored. */
  reference?: string;
  /** Gold passages. Ragas reference_contexts and DeepEval context. */
  referenceContexts?: string[];
  expectedTools?: DatasetToolRef[];
  expectedOutcome?: string;
  /** Classifier name to expected label. */
  expectedLabels?: Record<string, string>;
  /** This case's own pass/fail criteria, one per line, scored by rubric_score after the dataset's. */
  rubric?: string;
  /** False marks a question the corpus should not answer. */
  answerable?: boolean;
  questionType?: DatasetQuestionType;
  /** Set by a non-canonical importer and removed before the version is stored. */
  sourceDialect?: DatasetSourceDialect;
  observation?: FrozenObservation;
  /**
   * Images or PDF pages the model receives with the input. Vision models get them as they are;
   * `input` may also hold the user's own OCR text so text-only models can be tested too.
   */
  files?: DatasetCaseFile[];
  /**
   * False on cases whose expected values a model pre-filled and nobody has checked yet.
   * Absent means the case was written or imported by a person, so it counts as reviewed.
   */
  reviewed?: boolean;
}

export interface DatasetCaseFile {
  fileId: string;
  name: string;
  mimeType: string;
}

// ── Version reference (lightweight, stored in dataset's versions[]) ─

export interface DatasetVersionRef {
  version: number;
  versionId: ObjectId;
  sampleCount: number;
  storageSizeMb: number;
  status: DatasetVersionStatus;
  /** Copy of the version's PII scan status, so lists needn't load cases. Absent: not scanned. */
  piiStatus?: PiiScanStatus;
  createdBy: ObjectId;
  createdAt: Date;
}

/** One benchmark that keeps a dataset from being deleted. */
export interface DatasetUse {
  /** Null when only runs are left and their benchmark is gone. */
  id: string | null;
  name: string;
  /** The version its next run sends, or for `pastOnly` the latest version its runs used. */
  version: number;
  archived: boolean;
  /** The benchmark now uses another dataset; only its earlier runs used this one. */
  pastOnly: boolean;
}

// ── Version document (separate collection with samples) ─────────────

export interface GoldenDatasetVersionDocument {
  _id: ObjectId;
  datasetId: ObjectId;
  organizationId: ObjectId;
  version: number;
  samples: GoldenDatasetSample[];
  metadata: {
    sampleCount: number;
    avgInputLength: number;
    avgOutputLength: number;
    family?: DatasetFamily;
    turnMode?: DatasetTurnMode;
    sourceDialect?: DatasetSourceDialect;
    reviewStatus?: DatasetReviewStatus;
    warnings?: string[];
    /** Cases still holding model pre-filled answers; computed when samples are read. */
    unreviewedCases?: number;
    /** Personal data and secrets found when the version was stored. Absent: not scanned. */
    piiScan?: DatasetPiiScan;
  };
  storageSizeMb: number;
  status: DatasetVersionStatus;
  createdBy: ObjectId;
  createdAt: Date;
}

// ── Dataset document ────────────────────────────────────────────────

import type { DatasetField, DatasetTaskType } from "../../../../dataset-task-types";

export interface GoldenDatasetDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  /** Project the dataset belongs to. Only that project's benchmarks and members can use it. */
  projectId: ObjectId;
  /** The project's team, copied at create time (file storage, reports). */
  teamId: ObjectId | null;
  name: string;
  description?: string;
  /** True when created from the curated sample catalog (import flow). */
  isSample?: boolean;
  /** Stable id matching catalog entry / scenario (e.g. CONTENT_MODERATION). */
  sampleId?: string;
  /** What the dataset tests; picks default metrics and review views. */
  taskType?: DatasetTaskType;
  /** Extraction datasets: fields each case's expected JSON holds, scored one by one. */
  fieldSchema?: DatasetField[];
  /** What a good answer does, as pass/fail criteria every case is judged against (rubric_score). */
  criteria?: string[];
  /** Cases send images or PDF pages to the model. */
  hasImages?: boolean;
  currentVersion: number;
  versions: DatasetVersionRef[];
  format: DatasetFormat;
  status: DatasetStatus;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

// ── Input types ─────────────────────────────────────────────────────

export interface CreateDatasetInput {
  projectId: string;
  /** The project's team; the service fills it from the project. */
  teamId?: string | null;
  name: string;
  description?: string;
  format: DatasetFormat;
  isSample?: boolean;
  sampleId?: string;
  taskType?: DatasetTaskType;
  fieldSchema?: DatasetField[];
  criteria?: string[];
  hasImages?: boolean;
}

export interface UpdateDatasetInput {
  name?: string;
  description?: string;
  reviewStatus?: DatasetReviewStatus;
  taskType?: DatasetTaskType;
  fieldSchema?: DatasetField[];
  criteria?: string[];
  hasImages?: boolean;
}

// ── Tier limits ─────────────────────────────────────────────────────
// Dataset counts are limited through the billing account (see org-limits.ts). -1 means unlimited.

export const TIER_DATASET_STORAGE_LIMITS: Record<OrganizationPlan, number> = {
  free: 1024,
  starter: 5120,
  growth: 51200,
  business: 256000,
  enterprise: -1,
};


/** Three-row datasets created by "Run this example". They do not use the free sample slot. */
export const EXAMPLE_SLICE_SAMPLE_IDS = [
  "example:TOPIC_CLASSIFICATION",
  "example:TOPIC_CLASSIFICATION:routing",
  "example:LEGAL_SUMMARIZATION",
  "example:DOC_QA",
] as const;

export function isExampleSliceSampleId(sampleId: string | undefined): boolean {
  return (
    !!sampleId &&
    (EXAMPLE_SLICE_SAMPLE_IDS as readonly string[]).includes(sampleId)
  );
}

// ── Error classes ───────────────────────────────────────────────────

export class DatasetNotFoundError extends Error {
  constructor(id: string) {
    super(`Dataset "${id}" not found`);
    this.name = "DatasetNotFoundError";
  }
}

export class DatasetNameConflictError extends Error {
  constructor(name: string) {
    super(`Dataset name "${name}" already exists in this scope`);
    this.name = "DatasetNameConflictError";
  }
}

export class DatasetLimitError extends Error {
  constructor(limit: number) {
    super(
      `Organization has reached the dataset limit (${limit}) for its current plan. Please upgrade to create more datasets.`,
    );
    this.name = "DatasetLimitError";
  }
}

export class DatasetStorageLimitError extends Error {
  constructor(limitMb: number) {
    super(
      `Organization has reached the dataset storage limit (${limitMb} MB) for its current plan. Please upgrade for more storage.`,
    );
    this.name = "DatasetStorageLimitError";
  }
}

export class DatasetInUseError extends Error {
  constructor(readonly usage: DatasetUse[]) {
    const names = [...new Set(usage.map((use) => `"${use.name}"`))].join(", ");
    super(`This dataset can't be deleted because benchmarks use it: ${names}.`);
    this.name = "DatasetInUseError";
  }
}

/** The dataset moved to another version between reading it and saving the next one. */
export class DatasetVersionConflictError extends Error {
  constructor(readonly currentVersion: number) {
    super(`This dataset has changed since you opened it. It is now at v${currentVersion}. Reload it, then try again.`);
    this.name = "DatasetVersionConflictError";
  }
}

/** Someone else saved the case after the person opened it. */
export class DatasetCaseConflictError extends Error {
  constructor(readonly sample: GoldenDatasetSample) {
    super("Someone else changed this record while you were working on it.");
    this.name = "DatasetCaseConflictError";
  }
}

export class DatasetFormatError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "DatasetFormatError";
  }
}

export class SampleAlreadyImportedError extends Error {
  constructor(sampleId: string) {
    super(`Sample dataset "${sampleId}" is already imported for this organization`);
    this.name = "SampleAlreadyImportedError";
  }
}
