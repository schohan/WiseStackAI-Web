import type { ObjectId } from "mongodb";
import type { RecommendationTier } from "../../../../modules/recommendation-engine/recommendation.schema";

/** Golden dataset linked as the canonical validation suite for an evaluation. */
export interface EvaluationCanonicalDatasetLink {
  datasetId: ObjectId;
  datasetVersion: number;
  linkedAt: Date;
  linkedBy: ObjectId;
}

/** Champion model accepted for this evaluation run. */
export interface EvaluationChampionSelection {
  modelId: string;
  tier: RecommendationTier;
  acceptedAt: Date;
  acceptedBy: ObjectId;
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
