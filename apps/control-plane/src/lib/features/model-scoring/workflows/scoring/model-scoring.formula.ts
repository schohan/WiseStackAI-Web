import { capabilityMatchesFilterLabel } from "../../../model-registry/workflows/catalog/registry-capabilities";
import {
  DEFAULT_SCORING_PROFILE,
  MANUAL_BOOST_MAX,
  MANUAL_BOOST_MIN,
  SCORING_CATEGORIES,
  UNKNOWN_RELEASE_RECENCY,
  ScoringProfileValidationError,
  scoringCategoryById,
  type CategoryScore,
  type ModelScoringProfile,
  type ScoredModel,
  type ScoringBreakdown,
  type ScoringCategoryDef,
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

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1]! + sorted[mid]!) / 2;
  }
  return sorted[mid]!;
}

export function meanOfKeys(
  leaderboardScores: Record<string, number>,
  keys: readonly string[],
): number | null {
  const vals: number[] = [];
  for (const key of keys) {
    const v = leaderboardScores[key];
    if (typeof v === "number" && Number.isFinite(v)) vals.push(v);
  }
  if (vals.length === 0) return null;
  return vals.reduce((sum, v) => sum + v, 0) / vals.length;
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
  bench: number | null;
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
  if (override && override.length > 0) return override;
  return category.leaderboardScoreKeys;
}

function rawFactorsFor(
  subject: ScoringSubject,
  category: ScoringCategoryDef,
  profile: ModelScoringProfile,
  now: Date,
): RawFactors {
  return {
    bench: meanOfKeys(subject.leaderboardScores, categoryBenchKeys(profile, category)),
    cost: subject.costPer1k,
    context: subject.contextWindow,
    perf: subject.generalPerformance,
    recency: recencyNorm(
      subject.releasedAt,
      now,
      profile.recencyHalfLifeDays,
    ),
  };
}

function fillWithMedian(
  values: Array<number | null>,
): { filled: number[]; usedMedian: boolean } {
  const present = values.filter(
    (v): v is number => v != null && Number.isFinite(v),
  );
  const med = median(present);
  const filled = values.map((v) => {
    if (v != null && Number.isFinite(v)) return v;
    return med ?? 0.5;
  });
  return { filled, usedMedian: med != null };
}

function normalizeColumn(values: number[]): number[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return values.map((v) => minMaxNorm(v, min, max));
}

function weightedComputed(
  norms: ScoringBreakdown,
  weights: ScoringWeights,
): number {
  const score =
    100 *
    (weights.leaderboardScores * norms.bench +
      weights.cost * (1 - norms.cost) +
      weights.contextWindow * norms.context +
      weights.generalPerformance * norms.perf +
      weights.recency * norms.recency);
  return Math.round(score * 100) / 100;
}

function emptyBreakdown(): ScoringBreakdown {
  return { bench: 0.5, cost: 0.5, context: 0.5, perf: 0.5, recency: 0.5 };
}

export function scoreCategoryCohort(
  subjects: ScoringSubject[],
  category: ScoringCategoryDef,
  profile: ModelScoringProfile,
  now: Date = new Date(),
): ScoredModel[] {
  const members = subjects.filter((s) => subjectMatchesCategory(s, category));
  if (members.length === 0) return [];

  const raw = members.map((s) => rawFactorsFor(s, category, profile, now));
  const bench = fillWithMedian(raw.map((r) => r.bench));
  const cost = fillWithMedian(raw.map((r) => r.cost));
  const context = fillWithMedian(raw.map((r) => r.context));
  const perf = fillWithMedian(raw.map((r) => r.perf));
  const recency = raw.map((r) => r.recency);

  const benchN = normalizeColumn(bench.filled);
  const costN = normalizeColumn(cost.filled);
  const contextN = normalizeColumn(context.filled);
  const perfN = normalizeColumn(perf.filled);
  const recencyN = normalizeColumn(recency);

  const scored: ScoredModel[] = members.map((subject, i) => {
    const breakdown: ScoringBreakdown = {
      bench: benchN[i]!,
      cost: costN[i]!,
      context: contextN[i]!,
      perf: perfN[i]!,
      recency: recencyN[i]!,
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
): ScoredModel[] {
  const byId = new Map<string, ScoredModel>();

  for (const category of SCORING_CATEGORIES) {
    const cohort = scoreCategoryCohort(subjects, category, profile, now);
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

  // Subjects that matched no category still get a neutral overall score + boost.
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
  options?: { providerSlugs?: string[]; topN?: number; now?: Date },
): { models: ScoredModel[]; totalMatching: number } {
  const category = scoringCategoryById(categoryId);
  if (!category) {
    throw new ScoringProfileValidationError(`Unknown category "${categoryId}"`);
  }
  const now = options?.now ?? new Date();
  const all = scoreAllCategories(subjects, profile, now);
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
