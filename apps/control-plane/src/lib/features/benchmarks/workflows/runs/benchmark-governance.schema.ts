import type { ObjectId } from "mongodb";
import type { RecommendationTier } from "../../../../modules/recommendation-engine/recommendation.schema";

export type BenchmarkGateSeverity = "warn" | "fail";

/** A quality threshold optionally limited to a dataset slice. */
export interface BenchmarkMetricGate {
  metric: string;
  operator: "gte" | "lte";
  threshold: number;
  severity: BenchmarkGateSeverity;
  slice?: { tags?: string[]; metadata?: Record<string, string> };
}

/** An approved benchmark used to evaluate a completed run. */
export interface BenchmarkBaseline {
  id: string;
  name: string;
  gates: BenchmarkMetricGate[];
  approvedAt: Date;
  approvedBy: ObjectId;
  approvalReason: string;
}

export interface BenchmarkGateOutcome {
  metric: string;
  severity: BenchmarkGateSeverity;
  passed: boolean;
  observed: number | null;
  threshold: number;
  slice?: BenchmarkMetricGate["slice"];
}

export interface BenchmarkGovernanceDecision {
  baselineId: string;
  status: "passed" | "warned" | "failed";
  outcomes: BenchmarkGateOutcome[];
  evaluatedAt: Date;
}

/** Controls access to raw benchmark artifacts and their lifecycle. */
export interface BenchmarkDataPolicy {
  retentionDays: number;
  redactRawOutputs: boolean;
  exportRawOutputs: boolean;
  updatedAt: Date;
  updatedBy: ObjectId;
}

/** Golden dataset linked as the canonical validation suite for a benchmark. */
export interface BenchmarkCanonicalDatasetLink {
  datasetId: ObjectId;
  datasetVersion: number;
  linkedAt: Date;
  linkedBy: ObjectId;
}

/** ApprovedModel model accepted for this benchmark run. */
/**
 * The approved approved model. `acceptedBy` / `acceptedAt` record who proposed it;
 * `approvedBy` / `approvedAt` record the reviewer (absent on legacy approved models
 * saved before the approval step existed).
 */
export interface BenchmarkApprovedModel {
  modelId: string;
  tier: RecommendationTier;
  acceptedAt: Date;
  acceptedBy: ObjectId;
  approvedAt?: Date;
  approvedBy?: ObjectId;
  /** Prompt version the approved run used. Drift re-runs send this version, never the latest. */
  prompt?: { templateId: string; version: number };
  /** Decisions made without a benchmark: why none ran, and what they rest on. */
  withoutBenchmark?: DecisionWithoutBenchmark;
  /** Set when a later approval for the same project and scenario replaced this one. */
  supersededAt?: Date;
  supersededBy?: ApprovalReplacement;
}

/** The approval that replaced an earlier one in the same project and scenario. */
export interface ApprovalReplacement {
  /** The record the new approval was made on (a run, a decision record or a legacy benchmark). */
  benchmarkId: string;
  modelId: string;
  approvedBy: ObjectId;
}

/** Shown to approvers in place of benchmark evidence. */
export interface DecisionWithoutBenchmark {
  reason: string;
  /** The Quick Compare the model was picked from. */
  quickCompareId: string;
  modelName: string;
}

/** Shortest written reason accepted for skipping the benchmark. */
export const NO_BENCHMARK_REASON_MIN = 20;

/**
 * proposed → approved | rejected | changes_requested | withdrawn;
 * changes_requested → proposed (resubmitted) | withdrawn.
 */
export const RECOMMENDATION_STATUSES = ["proposed", "approved", "rejected", "changes_requested", "withdrawn"] as const;
export type RecommendationStatus = (typeof RECOMMENDATION_STATUSES)[number];

/**
 * A model decision submitted for approval. It becomes `approved model`
 * only when someone other than the proposer approves it.
 */
export interface BenchmarkRecommendation {
  modelId: string;
  tier: RecommendationTier;
  status: RecommendationStatus;
  proposedAt: Date;
  proposedBy: ObjectId;
  reason?: string;
  reviewedAt?: Date;
  reviewedBy?: ObjectId;
  reviewNote?: string;
  withoutBenchmark?: DecisionWithoutBenchmark;
  /** Every state change, oldest first: who moved it, when, and why. */
  history?: DecisionEvent[];
}

export interface DecisionEvent {
  status: RecommendationStatus;
  actorId: ObjectId;
  at: Date;
  note?: string;
}

export const DRIFT_WATCH_TYPES = [
  "economic",
  "pricing",
  "capability",
  "deprecation",
  "terms",
  "new_model",
] as const;

export type DriftWatchType = (typeof DRIFT_WATCH_TYPES)[number];

/** Per-benchmark drift / new-model watch. */
export interface BenchmarkDriftWatchConfig {
  enabled: boolean;
  enabledAt?: Date;
  enabledBy?: ObjectId;
  types?: DriftWatchType[];
  /**
   * When true, the scheduler re-runs the canonical dataset on the approved model
   * and similar models. Omitted means on if `economic` or `new_model` is watched.
   */
  functionalRecheck?: boolean;
  /** Similar models included besides the approved model. Default 3. Range 1–10. */
  maxChallengers?: number;
}

export function isFunctionalRecheckEnabled(
  watch: BenchmarkDriftWatchConfig | undefined,
): boolean {
  if (!watch?.enabled) return false;
  if (watch.functionalRecheck === false) return false;
  if (watch.functionalRecheck === true) return true;
  const types = watch.types ?? DEFAULT_DRIFT_WATCH_TYPES;
  return types.includes("economic") || types.includes("new_model");
}

export function resolveMaxChallengers(
  watch: BenchmarkDriftWatchConfig | undefined,
): number {
  const value = watch?.maxChallengers;
  if (value == null || !Number.isInteger(value) || value < 1) return 3;
  return Math.min(value, 10);
}

export const DEFAULT_DRIFT_WATCH_TYPES: DriftWatchType[] = [
  "economic",
  "pricing",
  "capability",
  "deprecation",
  "new_model",
];

export class BenchmarkApproveModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BenchmarkApproveModelError";
  }
}

export class BenchmarkRecommendationReviewError extends Error {
  constructor(
    message: string,
    readonly code: "NO_PENDING_PROPOSAL" | "SELF_APPROVAL" | "NOT_APPROVER" | "NOT_PROPOSER" | "INVALID_STATE" = "INVALID_STATE",
  ) {
    super(message);
    this.name = "BenchmarkRecommendationReviewError";
  }
}

export class BenchmarkDriftWatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BenchmarkDriftWatchError";
  }
}

export class BenchmarkDatasetScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BenchmarkDatasetScopeError";
  }
}

/** The proposal's history with one more state change appended (oldest first). */
export function withEvent(
  proposal: Pick<BenchmarkRecommendation, "history"> | undefined,
  event: DecisionEvent,
): DecisionEvent[] {
  const entry: DecisionEvent = { status: event.status, actorId: event.actorId, at: event.at };
  if (event.note?.trim()) entry.note = event.note.trim();
  return [...(proposal?.history ?? []), entry];
}
