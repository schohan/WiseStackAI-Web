/** systemConfig key for the global scoring profile. */
export const MODEL_SCORING_CONFIG_KEY = "modelScoring";

export const MANUAL_BOOST_MIN = 0;
export const MANUAL_BOOST_MAX = 100;

export interface ScoringWeights {
  leaderboardScores: number;
  cost: number;
  contextWindow: number;
  generalPerformance: number;
  recency: number;
}

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  leaderboardScores: 0.4,
  cost: 0.2,
  contextWindow: 0.15,
  generalPerformance: 0.15,
  recency: 0.1,
};

export interface ScoringCategoryDef {
  id: string;
  label: string;
  /** Capability labels (OR). A model matches if it has any of these. */
  capabilities: readonly string[];
  /**
   * Benchmark keys for this category. Each key is percentile-ranked within the
   * cohort before averaging. Never list `PERF_LEADERBOARD_KEY` here: it is the
   * general performance factor, and the formula drops it from bench keys.
   */
  leaderboardScoreKeys: readonly string[];
}

export const SCORING_CATEGORIES: readonly ScoringCategoryDef[] = [
  {
    id: "text-generation",
    label: "Text generation",
    capabilities: ["Text-to-text", "Chat"],
    leaderboardScoreKeys: ["mmluPro", "gpqa", "ifBench", "hle"],
  },
  {
    id: "reasoning",
    label: "Reasoning",
    capabilities: ["Reasoning"],
    leaderboardScoreKeys: [
      "gpqa",
      "hle",
      "mmluPro",
      "aime25",
      "artificialAnalysisMathIndex",
    ],
  },
  {
    id: "code",
    label: "Code",
    capabilities: ["Code"],
    leaderboardScoreKeys: [
      "liveCodeBench",
      "humanEval",
      "sciCode",
      "terminalBenchHard",
      "artificialAnalysisCodingIndex",
    ],
  },
  {
    id: "structured-outputs",
    label: "Structured outputs",
    capabilities: ["Structured outputs"],
    leaderboardScoreKeys: ["ifBench"],
  },
  {
    id: "embedding",
    label: "Embedding",
    capabilities: ["Embedding"],
    leaderboardScoreKeys: [],
  },
  {
    id: "reranking",
    label: "Reranking",
    capabilities: ["Reranking"],
    leaderboardScoreKeys: [],
  },
  {
    id: "tools",
    label: "Function calling / Tools",
    capabilities: ["Function calling / Tools"],
    leaderboardScoreKeys: ["tau2", "terminalBenchHard", "artificialAnalysisAgenticIndex"],
  },
  {
    id: "vision",
    label: "Vision",
    capabilities: ["Vision"],
    leaderboardScoreKeys: [],
  },
  {
    id: "speech-to-text",
    label: "Speech to text",
    capabilities: ["Speech-to-text"],
    leaderboardScoreKeys: [],
  },
  {
    id: "text-to-speech",
    label: "Text to speech",
    capabilities: ["Text-to-speech"],
    leaderboardScoreKeys: [],
  },
  {
    id: "text-to-image",
    label: "Text to image",
    capabilities: ["Text-to-image"],
    leaderboardScoreKeys: [],
  },
  {
    id: "image-editing",
    label: "Image editing",
    capabilities: ["Image editing"],
    leaderboardScoreKeys: [],
  },
  {
    id: "text-to-video",
    label: "Text to video",
    capabilities: ["Text-to-video"],
    leaderboardScoreKeys: [],
  },
  {
    id: "image-to-video",
    label: "Image to video",
    capabilities: ["Image-to-video"],
    leaderboardScoreKeys: [],
  },
] as const;

export type ScoringCategoryId = (typeof SCORING_CATEGORIES)[number]["id"];

export const UNKNOWN_RELEASE_RECENCY = 0.3;

/** Composite index used as the general performance factor (counted once). */
export const PERF_LEADERBOARD_KEY = "artificialAnalysisIntelligenceIndex";

/**
 * Percentile given to a missing quality factor (bench or general performance).
 * Unproven models count as lower quartile, not average, so a model with no
 * benchmark data does not outrank measured models on price alone.
 */
export const MISSING_QUALITY_PRIOR = 0.25;

/** Price and context are clipped to these cohort percentiles before scaling. */
export const ROBUST_CLIP_LOW = 0.05;
export const ROBUST_CLIP_HIGH = 0.95;

/** Largest adjustment (score points, either way) from WiseStack Quick Compare winners. */
export const EVIDENCE_MAX_POINTS = 10;
/** Pseudo-count that shrinks win lift toward neutral when there are few compares. */
export const EVIDENCE_PRIOR = 2;

export interface ModelScoringProfile {
  version: number;
  topN: number;
  recencyHalfLifeDays: number;
  weights: ScoringWeights;
  /** Optional per-category benchmark key overrides (category id → keys). */
  categoryLeaderboardScoreKeys: Record<string, string[]>;
}

export const DEFAULT_SCORING_PROFILE: ModelScoringProfile = {
  version: 1,
  topN: 10,
  recencyHalfLifeDays: 180,
  weights: { ...DEFAULT_SCORING_WEIGHTS },
  categoryLeaderboardScoreKeys: Object.fromEntries(
    SCORING_CATEGORIES.map((c) => [c.id, [...c.leaderboardScoreKeys]]),
  ),
};

export interface ScoringBreakdown {
  bench: number;
  cost: number;
  context: number;
  perf: number;
  recency: number;
  /** Share of quality factors (bench, perf) backed by real data, 0–1. Missing on scores computed before v2. */
  coverage?: number;
  /** Points added (or removed) from Quick Compare winners. Missing on scores computed before v2. */
  evidence?: number;
}

/** Quick Compare results for one model in one category. */
export interface ModelEvidence {
  /** Times the model was picked as the winner. */
  wins: number;
  /** Wins expected by chance: sum of 1 / candidates over decided compares it was in. */
  expected: number;
  /** Decided compares the model was in. */
  compares: number;
}

/** Category id → inference id → evidence. */
export type ScoringEvidence = Record<string, Record<string, ModelEvidence>>;

export interface CategoryScore {
  computed: number;
  final: number;
  rank: number;
  breakdown: ScoringBreakdown;
}

export interface ModelScoringState {
  computedScore: number;
  finalScore: number;
  manualBoost: number;
  categoryRanks: Record<string, CategoryScore>;
  breakdown: ScoringBreakdown;
  scoredAt: Date;
  profileVersion: number;
}

export interface ScoringSubject {
  mongoId: string;
  inferenceId: string;
  name: string;
  providerSlug: string;
  providerLabel: string;
  status: string;
  capabilities: string[];
  /** Null when missing or zero. */
  contextWindow: number | null;
  /** Combined input+output per 1K tokens. 0 means free; null means unknown. */
  costPer1k: number | null;
  leaderboardScores: Record<string, number>;
  generalPerformance: number | null;
  releasedAt: Date | null;
  manualBoost: number;
}

export interface ScoredModel {
  subject: ScoringSubject;
  computedScore: number;
  finalScore: number;
  breakdown: ScoringBreakdown;
  categoryRanks: Record<string, CategoryScore>;
}

export class ScoringProfileValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScoringProfileValidationError";
  }
}

export function scoringCategoryById(
  id: string,
): ScoringCategoryDef | undefined {
  return SCORING_CATEGORIES.find((c) => c.id === id);
}
export type ScoringListSortOrder = "asc" | "desc";

export const SCORING_LIST_SORT_ORDERS = {
  name: "asc",
  providerSlug: "asc",
  categoryRank: "asc",
  computedScore: "desc",
  coverage: "desc",
  manualBoost: "desc",
  finalScore: "desc",
  costPer1k: "asc",
  contextWindow: "desc",
  releasedAt: "desc",
} as const satisfies Record<string, ScoringListSortOrder>;

export type ScoringListSortField = keyof typeof SCORING_LIST_SORT_ORDERS;

export function isScoringListSortField(value: string | null): value is ScoringListSortField {
  return value !== null && Object.hasOwn(SCORING_LIST_SORT_ORDERS, value);
}
