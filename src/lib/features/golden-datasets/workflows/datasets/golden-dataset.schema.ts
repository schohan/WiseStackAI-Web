import type { ObjectId } from "mongodb";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";

// ── Collections ─────────────────────────────────────────────────────

export const GOLDEN_DATASETS_COLLECTION = "goldenDatasets";
export const GOLDEN_DATASET_VERSIONS_COLLECTION = "goldenDatasetVersions";

// ── Status ──────────────────────────────────────────────────────────

export type DatasetStatus = "active" | "archived";
export type DatasetVersionStatus = "processing" | "ready" | "error";
export type DatasetFormat = "json" | "csv" | "jsonl";

/** Where a dataset is visible and who owns it. */
export type DatasetScope = "org" | "team" | "evaluation";

// ── Sample ──────────────────────────────────────────────────────────

export interface GoldenDatasetSample {
  input: string;
  expectedOutput: string;
  evaluationCriteria?: string[];
  /** Retrieval context chunks (DeepEval-style). */
  context?: string[];
  /** Originating document name when synthesized from files. */
  sourceFile?: string;
  synthesisMetadata?: {
    provider: string;
    jobId: string;
    generatedAt: string;
    inferenceId?: string;
    displayName?: string;
    runner?: "mock" | "live";
  };
}

// ── Version reference (lightweight, stored in dataset's versions[]) ─

export interface DatasetVersionRef {
  version: number;
  versionId: ObjectId;
  sampleCount: number;
  storageSizeMb: number;
  status: DatasetVersionStatus;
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
  };
  storageSizeMb: number;
  status: DatasetVersionStatus;
  createdBy: ObjectId;
  createdAt: Date;
}

// ── Dataset document ────────────────────────────────────────────────

export interface GoldenDatasetDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  /** Sharing scope; determines visibility rules with teamId / evaluationId. */
  scope: DatasetScope;
  /** Set for team-scoped datasets; null for org-wide. */
  teamId: ObjectId | null;
  /** Parent workspace when scope is evaluation. */
  presetId?: ObjectId;
  /** Owning evaluation when scope is evaluation. */
  evaluationId?: ObjectId;
  projectId?: ObjectId;
  name: string;
  description?: string;
  /** True when created from the curated sample catalog (import flow). */
  isSample?: boolean;
  /** Stable id matching catalog entry / scenario (e.g. CONTENT_MODERATION). */
  sampleId?: string;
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
  /** Required when scope is `team` or `evaluation`. */
  teamId?: string | null;
  /** Required when scope is `evaluation`. */
  evaluationId?: string;
  /** Workspace id when scope is `evaluation`. */
  presetId?: string;
  projectId?: string;
  name: string;
  description?: string;
  format: DatasetFormat;
  isSample?: boolean;
  sampleId?: string;
}

export interface UpdateDatasetInput {
  name?: string;
  description?: string;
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
      `Dataset "${id}" is referenced by active evaluations and cannot be deleted.`,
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
