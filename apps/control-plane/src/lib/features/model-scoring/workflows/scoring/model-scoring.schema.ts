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
  /** Preferred benchmark keys for this category. */
  leaderboardScoreKeys: readonly string[];
}

export const SCORING_CATEGORIES: readonly ScoringCategoryDef[] = [
  {
    id: "text-generation",
    label: "Text generation",
    capabilities: ["Text-to-text", "Chat"],
    leaderboardScoreKeys: [
      "artificialAnalysisIntelligenceIndex",
      "mmluPro",
      "gpqa",
      "ifBench",
    ],
  },
  {
    id: "reasoning",
    label: "Reasoning",
    capabilities: ["Reasoning"],
    leaderboardScoreKeys: [
      "artificialAnalysisIntelligenceIndex",
      "gpqa",
      "hle",
      "mmluPro",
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
    ],
  },
  {
    id: "structured-outputs",
    label: "Structured outputs",
    capabilities: ["Structured outputs"],
    leaderboardScoreKeys: ["ifBench", "artificialAnalysisIntelligenceIndex"],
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
    leaderboardScoreKeys: ["tau2", "terminalBenchHard"],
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
}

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
  /** Combined input+output per 1K tokens. Null when missing or zero. */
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
