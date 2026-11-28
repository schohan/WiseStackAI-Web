import type { ObjectId } from "mongodb";
import type { RecommendationTier } from "../../../../modules/recommendation-engine/recommendation.schema";

export type EvaluationGateSeverity = "warn" | "fail";

/** A quality threshold optionally limited to a dataset slice. */
export interface EvaluationMetricGate {
  metric: string;
  operator: "gte" | "lte";
  threshold: number;
  severity: EvaluationGateSeverity;
  slice?: { tags?: string[]; metadata?: Record<string, string> };
}

/** An approved benchmark used to evaluate a completed run. */
export interface EvaluationBaseline {
  id: string;
  name: string;
  gates: EvaluationMetricGate[];
  approvedAt: Date;
  approvedBy: ObjectId;
  approvalReason: string;
}

export interface EvaluationGateOutcome {
  metric: string;
  severity: EvaluationGateSeverity;
  passed: boolean;
  observed: number | null;
  threshold: number;
  slice?: EvaluationMetricGate["slice"];
}

export interface EvaluationGovernanceDecision {
  baselineId: string;
  status: "passed" | "warned" | "failed";
  outcomes: EvaluationGateOutcome[];
  evaluatedAt: Date;
}

/** Controls access to raw evaluation artifacts and their lifecycle. */
export interface EvaluationDataPolicy {
  retentionDays: number;
  redactRawOutputs: boolean;
  exportRawOutputs: boolean;
  updatedAt: Date;
  updatedBy: ObjectId;
}

/** Golden dataset linked as the canonical validation suite for an evaluation. */
export interface EvaluationCanonicalDatasetLink {
  datasetId: ObjectId;
  datasetVersion: number;
  linkedAt: Date;
  linkedBy: ObjectId;
}

/** Champion model accepted for this evaluation run. */
/**
 * The approved champion. `acceptedBy` / `acceptedAt` record who proposed it;
 * `approvedBy` / `approvedAt` record the reviewer (absent on legacy champions
 * saved before the approval step existed).
 */
export interface EvaluationChampionSelection {
  modelId: string;
  tier: RecommendationTier;
  acceptedAt: Date;
  acceptedBy: ObjectId;
  approvedAt?: Date;
  approvedBy?: ObjectId;
}

export const CHAMPION_PROPOSAL_STATUSES = ["proposed", "approved", "rejected"] as const;
export type ChampionProposalStatus = (typeof CHAMPION_PROPOSAL_STATUSES)[number];

/**
 * A model decision submitted for approval. It becomes `championSelection`
 * only when someone other than the proposer approves it.
 */
export interface EvaluationChampionProposal {
  modelId: string;
  tier: RecommendationTier;
  status: ChampionProposalStatus;
  proposedAt: Date;
  proposedBy: ObjectId;
  reason?: string;
  reviewedAt?: Date;
  reviewedBy?: ObjectId;
  reviewNote?: string;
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

/** Per-evaluation drift / new-model watch. */
export interface EvaluationDriftWatchConfig {
  enabled: boolean;
  enabledAt?: Date;
  enabledBy?: ObjectId;
  types?: DriftWatchType[];
  /**
   * When true, the scheduler re-runs the canonical dataset on the champion
   * and similar models. Omitted means on if `economic` or `new_model` is watched.
   */
  functionalRecheck?: boolean;
  /** Similar models included besides the champion. Default 3. Range 1–10. */
  maxChallengers?: number;
}

export function isFunctionalRecheckEnabled(
  watch: EvaluationDriftWatchConfig | undefined,
): boolean {
  if (!watch?.enabled) return false;
  if (watch.functionalRecheck === false) return false;
  if (watch.functionalRecheck === true) return true;
  const types = watch.types ?? DEFAULT_DRIFT_WATCH_TYPES;
  return types.includes("economic") || types.includes("new_model");
}

export function resolveMaxChallengers(
  watch: EvaluationDriftWatchConfig | undefined,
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

export class EvaluationAcceptChampionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvaluationAcceptChampionError";
  }
}

export class EvaluationChampionReviewError extends Error {
  constructor(
    message: string,
    readonly code: "NO_PENDING_PROPOSAL" | "SELF_APPROVAL" | "INVALID_STATE" = "INVALID_STATE",
  ) {
    super(message);
    this.name = "EvaluationChampionReviewError";
  }
}

export class EvaluationDriftWatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvaluationDriftWatchError";
  }
}

export class EvaluationDatasetScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvaluationDatasetScopeError";
  }
}
