import { capabilityMatchesFilterLabel } from "../../../model-registry/workflows/catalog/registry-capabilities";
import {
  DEFAULT_SCORING_PROFILE,
  EVIDENCE_MAX_POINTS,
  EVIDENCE_PRIOR,
  MANUAL_BOOST_MAX,
  MANUAL_BOOST_MIN,
  MISSING_QUALITY_PRIOR,
  PERF_LEADERBOARD_KEY,
  ROBUST_CLIP_HIGH,
  ROBUST_CLIP_LOW,
  SCORING_CATEGORIES,
  UNKNOWN_RELEASE_RECENCY,
  ScoringProfileValidationError,
  scoringCategoryById,
  type CategoryScore,
  type ModelEvidence,
  type ModelScoringProfile,
  type ScoredModel,
  type ScoringBreakdown,
  type ScoringCategoryDef,
  type ScoringEvidence,
  type ScoringSubject,
  type ScoringWeights,
} from "./model-scoring.schema";

const WEIGHT_SUM_TOLERANCE = 0.001;
const MS_PER_DAY = 86_400_000;

export function clampManualBoost(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(MANUAL_BOOST_MAX, Math.max(MANUAL_BOOST_MIN, n));
}

export function recencyNorm(
  releasedAt: Date | null,
  now: Date,
  halfLifeDays: number,
): number {
  if (!releasedAt) return UNKNOWN_RELEASE_RECENCY;
  const ageDays = (now.getTime() - releasedAt.getTime()) / MS_PER_DAY;
  if (ageDays < 0) return 1;
  const halfLife = halfLifeDays > 0 ? halfLifeDays : 180;
  return Math.pow(0.5, ageDays / halfLife);
}

export function minMaxNorm(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0.5;
  if (max <= min) return 0.5;
  return (value - min) / (max - min);
}

export function subjectMatchesCategory(
  subject: ScoringSubject,
  category: ScoringCategoryDef,
): boolean {
  return category.capabilities.some((cap) =>
    capabilityMatchesFilterLabel(subject.capabilities, cap),
  );
}

export function validateScoringProfile(
  input: Partial<ModelScoringProfile>,
): ModelScoringProfile {
  const base = DEFAULT_SCORING_PROFILE;
  const weights: ScoringWeights = {
    ...base.weights,
    ...(input.weights ?? {}),
  };

  for (const [key, value] of Object.entries(weights)) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new ScoringProfileValidationError(
        `Weight "${key}" must be a non-negative number`,
      );
    }
  }

  const sum =
    weights.leaderboardScores +
    weights.cost +
    weights.contextWindow +
    weights.generalPerformance +
    weights.recency;
  if (Math.abs(sum - 1) > WEIGHT_SUM_TOLERANCE) {
    throw new ScoringProfileValidationError(
      `Weights must sum to 1 (got ${sum.toFixed(3)})`,
    );
  }

  const topN = input.topN ?? base.topN;
  if (!Number.isInteger(topN) || topN < 1 || topN > 50) {
    throw new ScoringProfileValidationError("topN must be an integer from 1 to 50");
  }

  const recencyHalfLifeDays =
    input.recencyHalfLifeDays ?? base.recencyHalfLifeDays;
  if (
    typeof recencyHalfLifeDays !== "number" ||
    !Number.isFinite(recencyHalfLifeDays) ||
    recencyHalfLifeDays < 1
  ) {
    throw new ScoringProfileValidationError(
      "recencyHalfLifeDays must be a number >= 1",
    );
  }

  const version =
    typeof input.version === "number" && Number.isFinite(input.version)
      ? Math.max(1, Math.floor(input.version))
      : base.version;

  return {
    version,
    topN,
    recencyHalfLifeDays,
    weights,
    categoryLeaderboardScoreKeys: {
      ...base.categoryLeaderboardScoreKeys,
      ...(input.categoryLeaderboardScoreKeys ?? {}),
    },
  };
}

interface RawFactors {
  /** Category benchmark values by key (only keys the model has). */
  bench: Record<string, number>;
  /** Combined price per 1K tokens; 0 = free, null = unknown. */
  cost: number | null;
  context: number | null;
  perf: number | null;
  recency: number;
}

function categoryBenchKeys(
  profile: ModelScoringProfile,
  category: ScoringCategoryDef,
): readonly string[] {
  const override = profile.categoryLeaderboardScoreKeys[category.id];
  const keys = override && override.length > 0 ? override : category.leaderboardScoreKeys;
  // Saved profiles may still list the composite index; it is already the perf factor.
  return keys.filter((key) => key !== PERF_LEADERBOARD_KEY);
}

function rawFactorsFor(
  subject: ScoringSubject,
  benchKeys: readonly string[],
  profile: ModelScoringProfile,
  now: Date,
): RawFactors {
  const bench: Record<string, number> = {};
  for (const key of benchKeys) {
    const v = subject.leaderboardScores[key];
    if (typeof v === "number" && Number.isFinite(v)) bench[key] = v;
  }
  return {
    bench,
    cost: subject.costPer1k,
    context: subject.contextWindow,
    perf: subject.generalPerformance,
    recency: recencyNorm(subject.releasedAt, now, profile.recencyHalfLifeDays),
  };
}

/** Value at quantile `q` (0–1) of a sorted array, linear interpolation. */
export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return Number.NaN;
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/**
 * Mid-rank percentile of each present value among the present values (0–1).
 * Scale-free, so benchmarks on 0–1 and 0–100 scales average correctly. Ties
 * share a percentile; a single value is 0.5. Missing values stay null.
 */
export function percentileRanks(values: Array<number | null>): Array<number | null> {
  const present = values
    .filter((v): v is number => v != null && Number.isFinite(v))
    .sort((a, b) => a - b);
  const n = present.length;
  return values.map((v) => {
    if (v == null || !Number.isFinite(v)) return null;
    if (n === 1) return 0.5;
    let less = 0;
    let equal = 0;
    for (const p of present) {
      if (p < v) less += 1;
      else if (p === v) equal += 1;
    }
    return (less + (equal - 1) / 2) / (n - 1);
  });
}

/**
 * Log-scale, clip to the 5th–95th percentile, then min-max to 0–1. Missing
 * values take the cohort median (price and context say nothing about quality,
 * so neutral is right). `zeroIsBest` maps 0 (a free model) to the low end.
 */
export function robustScale(
  values: Array<number | null>,
  options: { zeroIsBest?: boolean } = {},
): number[] {
  const logs = values.map((v) => {
    if (v == null || !Number.isFinite(v) || v < 0) return null;
    if (v === 0) return options.zeroIsBest ? Number.NEGATIVE_INFINITY : null;
    return Math.log10(v);
  });
  const positive = logs
    .filter((v): v is number => v != null && Number.isFinite(v))
    .sort((a, b) => a - b);
  if (positive.length === 0) {
    return logs.map((v) => (v === Number.NEGATIVE_INFINITY ? 0 : 0.5));
  }
  const lo = quantile(positive, ROBUST_CLIP_LOW);
  const hi = quantile(positive, ROBUST_CLIP_HIGH);
  const med = quantile(positive, 0.5);
  return logs.map((v) => {
    if (v === Number.NEGATIVE_INFINITY) return 0;
    const x = v == null ? med : Math.min(hi, Math.max(lo, v));
    return minMaxNorm(x, lo, hi);
  });
}

/**
 * Score points from Quick Compare winners: win lift over chance, shrunk toward
 * neutral by `EVIDENCE_PRIOR`, mapped to ±`EVIDENCE_MAX_POINTS`.
 */
export function evidencePoints(evidence: ModelEvidence | undefined): number {
  if (!evidence || evidence.compares <= 0) return 0;
  const lift = (evidence.wins + EVIDENCE_PRIOR) / (evidence.expected + EVIDENCE_PRIOR);
  const signal = (lift - 1) / (lift + 1);
  return Math.round(EVIDENCE_MAX_POINTS * signal * 100) / 100;
}

function weightedComputed(
  norms: ScoringBreakdown,
  weights: ScoringWeights,
): number {
  const base =
    100 *
    (weights.leaderboardScores * norms.bench +
      weights.cost * (1 - norms.cost) +
      weights.contextWindow * norms.context +
      weights.generalPerformance * norms.perf +
      weights.recency * norms.recency);
  const score = Math.min(100, Math.max(0, base + (norms.evidence ?? 0)));
  return Math.round(score * 100) / 100;
}

function emptyBreakdown(): ScoringBreakdown {
  return {
    bench: MISSING_QUALITY_PRIOR,
    cost: 0.5,
    context: 0.5,
    perf: MISSING_QUALITY_PRIOR,
    recency: 0.5,
    coverage: 0,
    evidence: 0,
  };
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000;

export function scoreCategoryCohort(
  subjects: ScoringSubject[],
  category: ScoringCategoryDef,
  profile: ModelScoringProfile,
  now: Date = new Date(),
  evidence: ScoringEvidence = {},
): ScoredModel[] {
  const members = subjects.filter((s) => subjectMatchesCategory(s, category));
  if (members.length === 0) return [];

  const benchKeys = categoryBenchKeys(profile, category);
  const raw = members.map((s) => rawFactorsFor(s, benchKeys, profile, now));

  // Bench: percentile per key, then the mean of the keys each model has.
  const perKey = benchKeys.map((key) =>
    percentileRanks(raw.map((r) => r.bench[key] ?? null)),
  );
  const bench = members.map((_, i) => {
    const ranks = perKey
      .map((col) => col[i])
      .filter((v): v is number => v != null);
    return ranks.length > 0 ? ranks.reduce((a, b) => a + b, 0) / ranks.length : null;
  });
  const perf = percentileRanks(raw.map((r) => r.perf));
  const cost = robustScale(raw.map((r) => r.cost), { zeroIsBest: true });
  const context = robustScale(raw.map((r) => r.context));
  const categoryEvidence = evidence[category.id] ?? {};

  const scored: ScoredModel[] = members.map((subject, i) => {
    const qualityFactors = benchKeys.length > 0 ? [bench[i], perf[i]] : [perf[i]];
    const present = qualityFactors.filter((v) => v != null).length;
    // When one quality factor is missing, the other stands in for it, so the
    // quality share of the weight is measured by whatever data the model has.
    // With neither, both take the lower-quartile prior.
    const breakdown: ScoringBreakdown = {
      bench: round4(bench[i] ?? perf[i] ?? MISSING_QUALITY_PRIOR),
      cost: round4(cost[i]!),
      context: round4(context[i]!),
      perf: round4(perf[i] ?? bench[i] ?? MISSING_QUALITY_PRIOR),
      recency: round4(raw[i]!.recency),
      coverage: round4(present / qualityFactors.length),
      evidence: evidencePoints(categoryEvidence[subject.inferenceId]),
    };
    const computedScore = weightedComputed(breakdown, profile.weights);
    const boost = clampManualBoost(subject.manualBoost);
    const finalScore = Math.round((computedScore + boost) * 100) / 100;
    const categoryScore: CategoryScore = {
      computed: computedScore,
      final: finalScore,
      rank: 0,
      breakdown,
    };
    return {
      subject,
      computedScore,
      finalScore,
      breakdown,
      categoryRanks: { [category.id]: categoryScore },
    };
  });

  scored.sort(compareScoredModels);
  scored.forEach((row, idx) => {
    const cat = row.categoryRanks[category.id];
    if (cat) cat.rank = idx + 1;
  });

  return scored;
}

export function compareScoredModels(a: ScoredModel, b: ScoredModel): number {
  if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
  const aBoost = clampManualBoost(a.subject.manualBoost);
  const bBoost = clampManualBoost(b.subject.manualBoost);
  if (bBoost !== aBoost) return bBoost - aBoost;
  const aCost = a.subject.costPer1k ?? Number.POSITIVE_INFINITY;
  const bCost = b.subject.costPer1k ?? Number.POSITIVE_INFINITY;
  if (aCost !== bCost) return aCost - bCost;
  const aRel = a.subject.releasedAt?.getTime() ?? 0;
  const bRel = b.subject.releasedAt?.getTime() ?? 0;
  return bRel - aRel;
}

export function scoreAllCategories(
  subjects: ScoringSubject[],
  profile: ModelScoringProfile,
  now: Date = new Date(),
  evidence: ScoringEvidence = {},
): ScoredModel[] {
  const byId = new Map<string, ScoredModel>();

  for (const category of SCORING_CATEGORIES) {
    const cohort = scoreCategoryCohort(subjects, category, profile, now, evidence);
    for (const row of cohort) {
      const existing = byId.get(row.subject.inferenceId);
      if (!existing) {
        byId.set(row.subject.inferenceId, row);
        continue;
      }
      existing.categoryRanks = {
        ...existing.categoryRanks,
        ...row.categoryRanks,
      };
      if (row.computedScore > existing.computedScore) {
        existing.computedScore = row.computedScore;
        existing.breakdown = row.breakdown;
      }
      if (row.finalScore > existing.finalScore) {
        existing.finalScore = row.finalScore;
      }
    }
  }

  // Subjects that matched no category get the no-data score + boost.
  for (const subject of subjects) {
    if (byId.has(subject.inferenceId)) continue;
    const boost = clampManualBoost(subject.manualBoost);
    const breakdown = emptyBreakdown();
    const computedScore = weightedComputed(breakdown, profile.weights);
    byId.set(subject.inferenceId, {
      subject,
      computedScore,
      finalScore: Math.round((computedScore + boost) * 100) / 100,
      breakdown,
      categoryRanks: {},
    });
  }

  return [...byId.values()];
}

export function selectTopN(
  scored: ScoredModel[],
  categoryId: string,
  topN: number,
  providerSlugs?: string[],
): ScoredModel[] {
  const category = scoringCategoryById(categoryId);
  let rows = scored.filter((row) => {
    if (category && !subjectMatchesCategory(row.subject, category)) return false;
    if (providerSlugs && providerSlugs.length > 0) {
      const allowed = new Set(providerSlugs.map((s) => s.toLowerCase()));
      if (!allowed.has(row.subject.providerSlug.toLowerCase())) return false;
    }
    const status = row.subject.status.toLowerCase();
    if (status === "deprecated" || status === "inactive") return false;
    return true;
  });

  rows = rows.map((row) => {
    const cat = row.categoryRanks[categoryId];
    if (!cat) return row;
    return {
      ...row,
      computedScore: cat.computed,
      finalScore: cat.final,
      breakdown: cat.breakdown,
    };
  });

  rows.sort(compareScoredModels);
  return rows.slice(0, Math.max(1, topN));
}

/** @internal used by tests — score a single in-memory cohort for one category. */
export function rankTopNForCategory(
  subjects: ScoringSubject[],
  categoryId: string,
  profile: ModelScoringProfile,
  options?: {
    providerSlugs?: string[];
    topN?: number;
    now?: Date;
    evidence?: ScoringEvidence;
  },
): { models: ScoredModel[]; totalMatching: number } {
  const category = scoringCategoryById(categoryId);
  if (!category) {
    throw new ScoringProfileValidationError(`Unknown category "${categoryId}"`);
  }
  const now = options?.now ?? new Date();
  const all = scoreAllCategories(subjects, profile, now, options?.evidence);
  const filtered = selectTopN(
    all,
    categoryId,
    all.length,
    options?.providerSlugs,
  );
  const topN = options?.topN ?? profile.topN;
  return {
    models: filtered.slice(0, topN),
    totalMatching: filtered.length,
  };
}
