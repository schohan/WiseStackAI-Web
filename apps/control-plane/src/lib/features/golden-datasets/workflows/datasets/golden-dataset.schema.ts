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
export type DatasetScope = "org" | "team" | "benchmark";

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
  /** One rubric criterion. Not a stack of custom judge metrics. */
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
   * `url` is set only on the copy sent to the execution plane.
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
  url?: string;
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
  /** Sharing scope; determines visibility rules with teamId / benchmarkId. */
  scope: DatasetScope;
  /** Set for team-scoped datasets; null for org-wide. */
  teamId: ObjectId | null;
  /** Parent workspace when scope is benchmark. */
  presetId?: ObjectId;
  /** Owning benchmark when scope is benchmark. */
  benchmarkId?: ObjectId;
  projectId?: ObjectId;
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
  scope: DatasetScope;
  /** Required when scope is `team` or `benchmark`. */
  teamId?: string | null;
  /** Required when scope is `benchmark`. */
  benchmarkId?: string;
  /** Workspace id when scope is `benchmark`. */
  presetId?: string;
  projectId?: string;
  name: string;
  description?: string;
  format: DatasetFormat;
  isSample?: boolean;
  sampleId?: string;
  taskType?: DatasetTaskType;
  fieldSchema?: DatasetField[];
}

export interface UpdateDatasetInput {
  name?: string;
  description?: string;
  reviewStatus?: DatasetReviewStatus;
  taskType?: DatasetTaskType;
  fieldSchema?: DatasetField[];
}

// ── Tier limits (datasets per org) ──────────────────────────────────
// -1 means unlimited

export const TIER_DATASET_LIMITS: Record<OrganizationPlan, number> = {
  free: 1,
  starter: -1,
  growth: -1,
  business: -1,
  enterprise: -1,
};

export const TIER_DATASET_STORAGE_LIMITS: Record<OrganizationPlan, number> = {
  free: 1024,
  starter: 5120,
  growth: 51200,
  business: 256000,
  enterprise: -1,
};

export const TIER_SAMPLE_DATASET_CARVEOUT: Record<OrganizationPlan, number> = {
  free: 1,
  starter: 0,
  growth: 0,
  business: 0,
  enterprise: 0,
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
  constructor(id: string) {
    super(
      `Dataset "${id}" is referenced by active benchmarks and cannot be deleted.`,
    );
    this.name = "DatasetInUseError";
  }
}

export class DatasetFormatError extends Error {
  constructor(detail: string) {
    super(`Invalid dataset format: ${detail}`);
    this.name = "DatasetFormatError";
  }
}

export class SampleAlreadyImportedError extends Error {
  constructor(sampleId: string) {
    super(`Sample dataset "${sampleId}" is already imported for this organization`);
    this.name = "SampleAlreadyImportedError";
  }
}
