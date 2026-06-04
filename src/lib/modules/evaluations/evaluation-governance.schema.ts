import type { ObjectId } from "mongodb";
import type { RecommendationTier } from "../recommendation-engine/recommendation.schema";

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
  "workload",
  "new_model",
] as const;

export type DriftWatchType = (typeof DRIFT_WATCH_TYPES)[number];

/** Per-evaluation drift / new-model watch. */
export interface EvaluationDriftWatchConfig {
  enabled: boolean;
  enabledAt?: Date;
  enabledBy?: ObjectId;
  types?: DriftWatchType[];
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
