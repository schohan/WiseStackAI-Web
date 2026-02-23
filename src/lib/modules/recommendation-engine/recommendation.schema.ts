import type { ObjectId } from "mongodb";

// ── Collection ───────────────────────────────────────────────────────

export const RECOMMENDATION_SETS_COLLECTION = "recommendationSets";

// ── Tier type ────────────────────────────────────────────────────────

export type RecommendationTier = "performance" | "budget" | "balanced";

export const RECOMMENDATION_TIERS: RecommendationTier[] = [
  "performance",
  "budget",
  "balanced",
];

// ── Latency estimates ────────────────────────────────────────────────

export interface LatencyEstimates {
  p50: number | null;
  p95: number | null;
  p99: number | null;
}

// ── Recommendation (single tier) ────────────────────────────────────

export interface Recommendation {
  tier: RecommendationTier;
  modelId: string;
  providerId: string;
  modelName: string;
  providerName: string;
  projectedMonthlyCost: number;
  performanceScores: Record<string, number>;
  complianceStatus: Record<string, boolean>;
  latencyEstimates: LatencyEstimates;
  rationale: string;
}

// ── Recommendation set metadata ─────────────────────────────────────

export interface RecommendationMetadata {
  totalModelsConsidered: number;
  modelsExcluded: number;
  unsatisfiedConstraints?: string[];
}

// ── Recommendation set document ─────────────────────────────────────

export interface RecommendationSetDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  presetId: ObjectId;
  presetName: string;
  generatedAt: Date;
  recommendations: Recommendation[];
  metadata: RecommendationMetadata;
  selectedTier?: RecommendationTier;
  selectedBy?: ObjectId;
  selectedAt?: Date;
  overrideReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

// ── Input types ─────────────────────────────────────────────────────

export interface SelectRecommendationInput {
  tier: RecommendationTier;
  reason?: string;
}

// ── Engine result (before persistence) ──────────────────────────────

export interface RecommendationEngineResult {
  recommendations: Recommendation[];
  metadata: RecommendationMetadata;
}

// ── Error classes ───────────────────────────────────────────────────

export class RecommendationSetNotFoundError extends Error {
  constructor(id: string) {
    super(`Recommendation set "${id}" not found`);
    this.name = "RecommendationSetNotFoundError";
  }
}

export class NoQualifyingModelsError extends Error {
  constructor(constraints: string[]) {
    super(
      `No models qualify for recommendations. Unsatisfied constraints: ${constraints.join(", ")}`,
    );
    this.name = "NoQualifyingModelsError";
  }
}
