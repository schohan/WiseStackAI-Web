import { describe, expect, it } from "vitest";
import {
  clampManualBoost,
  compareScoredModels,
  median,
  minMaxNorm,
  rankTopNForCategory,
  recencyNorm,
  scoreCategoryCohort,
  validateScoringProfile,
} from "./model-scoring.formula";
import {
  DEFAULT_SCORING_PROFILE,
  SCORING_CATEGORIES,
  UNKNOWN_RELEASE_RECENCY,
  type ScoringSubject,
} from "./model-scoring.schema";

function subject(partial: Partial<ScoringSubject> & { inferenceId: string }): ScoringSubject {
  return {
    mongoId: partial.mongoId ?? partial.inferenceId,
    inferenceId: partial.inferenceId,
    name: partial.name ?? partial.inferenceId,
    providerSlug: partial.providerSlug ?? "acme",
    providerLabel: partial.providerLabel ?? "acme",
    status: partial.status ?? "active",
    capabilities: partial.capabilities ?? ["Chat", "Text-to-text"],
    contextWindow: partial.contextWindow ?? 128_000,
    costPer1k: partial.costPer1k ?? 0.02,
    leaderboardScores: partial.leaderboardScores ?? { mmluPro: 70 },
    generalPerformance: partial.generalPerformance ?? 70,
    releasedAt: partial.releasedAt ?? new Date("2024-01-01T00:00:00Z"),
    manualBoost: partial.manualBoost ?? 0,
  };
}

const textGen = SCORING_CATEGORIES.find((c) => c.id === "text-generation")!;
const tts = SCORING_CATEGORIES.find((c) => c.id === "text-to-speech")!;

describe("scoring formula helpers", () => {
  it("normalizes min-max to 0 and 1 at the extremes", () => {
    expect(minMaxNorm(10, 10, 20)).toBe(0);
    expect(minMaxNorm(20, 10, 20)).toBe(1);
    expect(minMaxNorm(15, 10, 20)).toBe(0.5);
  });

  it("uses a neutral 0.5 when the cohort has no spread", () => {
    expect(minMaxNorm(5, 5, 5)).toBe(0.5);
  });

  it("decays recency toward 0 and treats unknown dates as 0.3", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    expect(recencyNorm(null, now, 180)).toBe(UNKNOWN_RELEASE_RECENCY);
    expect(recencyNorm(now, now, 180)).toBe(1);
    const halfLifeAgo = new Date(now.getTime() - 180 * 86_400_000);
    expect(recencyNorm(halfLifeAgo, now, 180)).toBeCloseTo(0.5, 5);
  });

  it("computes a median", () => {
    expect(median([])).toBeNull();
    expect(median([3])).toBe(3);
    expect(median([1, 3, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it("clamps manual boost to 0–100", () => {
    expect(clampManualBoost(-5)).toBe(0);
    expect(clampManualBoost(250)).toBe(100);
    expect(clampManualBoost(40)).toBe(40);
  });
});

describe("validateScoringProfile", () => {
  it("rejects weights that do not sum to 1", () => {
    expect(() =>
      validateScoringProfile({
        weights: {
          leaderboardScores: 1,
          cost: 1,
          contextWindow: 0,
          generalPerformance: 0,
          recency: 0,
        },
      }),
    ).toThrow(/sum to 1/);
  });

  it("accepts the default profile", () => {
    const profile = validateScoringProfile(DEFAULT_SCORING_PROFILE);
    expect(profile.topN).toBe(10);
    expect(profile.weights.leaderboardScores).toBe(0.4);
  });
});

describe("category ranking", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const profile = DEFAULT_SCORING_PROFILE;

  it("ranks cheaper models higher when other factors are equal", () => {
    const cheap = subject({
      inferenceId: "acme/cheap",
      costPer1k: 0.001,
      leaderboardScores: { mmluPro: 80, gpqa: 80, ifBench: 80, artificialAnalysisIntelligenceIndex: 80 },
      generalPerformance: 80,
    });
    const pricey = subject({
      inferenceId: "acme/pricey",
      costPer1k: 0.05,
      leaderboardScores: { mmluPro: 80, gpqa: 80, ifBench: 80, artificialAnalysisIntelligenceIndex: 80 },
      generalPerformance: 80,
    });

    const ranked = scoreCategoryCohort([cheap, pricey], textGen, profile, now);
    expect(ranked[0]?.subject.inferenceId).toBe("acme/cheap");
    expect(ranked[0]!.finalScore).toBeGreaterThan(ranked[1]!.finalScore);
  });

  it("lets manualBoost pin a weaker model to the top", () => {
    const weak = subject({
      inferenceId: "acme/weak",
      costPer1k: 0.08,
      contextWindow: 8_000,
      leaderboardScores: { mmluPro: 20 },
      generalPerformance: 20,
      releasedAt: new Date("2020-01-01T00:00:00Z"),
      manualBoost: 100,
    });
    const strong = subject({
      inferenceId: "acme/strong",
      costPer1k: 0.002,
      contextWindow: 200_000,
      leaderboardScores: {
        mmluPro: 90,
        gpqa: 90,
        ifBench: 90,
        artificialAnalysisIntelligenceIndex: 90,
      },
      generalPerformance: 90,
      releasedAt: now,
    });

    const ranked = scoreCategoryCohort([weak, strong], textGen, profile, now);
    expect(ranked[0]?.subject.inferenceId).toBe("acme/weak");
  });

  it("does not mix TTS models into text-generation ranking", () => {
    const chat = subject({ inferenceId: "acme/chat" });
    const speech = subject({
      inferenceId: "acme/tts",
      capabilities: ["Text-to-speech"],
    });

    const ranked = scoreCategoryCohort([chat, speech], textGen, profile, now);
    expect(ranked.map((r) => r.subject.inferenceId)).toEqual(["acme/chat"]);

    const ttsRanked = scoreCategoryCohort([chat, speech], tts, profile, now);
    expect(ttsRanked.map((r) => r.subject.inferenceId)).toEqual(["acme/tts"]);
  });

  it("fills missing benchmarks with the cohort median instead of dumping the model", () => {
    const complete = subject({
      inferenceId: "acme/complete",
      leaderboardScores: { mmluPro: 80, gpqa: 80, ifBench: 80, artificialAnalysisIntelligenceIndex: 80 },
    });
    const sparse = subject({
      inferenceId: "acme/sparse",
      leaderboardScores: {},
      generalPerformance: null,
    });

    const ranked = scoreCategoryCohort([complete, sparse], textGen, profile, now);
    expect(ranked).toHaveLength(2);
    const sparseRow = ranked.find((r) => r.subject.inferenceId === "acme/sparse");
    expect(sparseRow).toBeDefined();
    expect(sparseRow!.computedScore).toBeGreaterThan(0);
  });

  it("prefers newer models when scores and cost tie", () => {
    const older = subject({
      inferenceId: "acme/old",
      releasedAt: new Date("2023-01-01T00:00:00Z"),
    });
    const newer = subject({
      inferenceId: "acme/new",
      releasedAt: new Date("2026-01-01T00:00:00Z"),
    });
    const a: ReturnType<typeof scoreCategoryCohort>[number] = {
      subject: older,
      computedScore: 50,
      finalScore: 50,
      breakdown: { bench: 0.5, cost: 0.5, context: 0.5, perf: 0.5, recency: 0.2 },
      categoryRanks: {},
    };
    const b = { ...a, subject: newer, breakdown: { ...a.breakdown, recency: 0.9 } };
    expect(compareScoredModels(a, b)).toBeGreaterThan(0);
  });

  it("filters by provider and returns fewer than top N with a matching count", () => {
    const models = [
      subject({ inferenceId: "openai/a", providerSlug: "openai" }),
      subject({ inferenceId: "openai/b", providerSlug: "openai" }),
      subject({ inferenceId: "anthropic/c", providerSlug: "anthropic" }),
    ];
    const result = rankTopNForCategory(models, "text-generation", profile, {
      providerSlugs: ["openai"],
      topN: 10,
      now,
    });
    expect(result.totalMatching).toBe(2);
    expect(result.models).toHaveLength(2);
    expect(result.models.every((m) => m.subject.providerSlug === "openai")).toBe(true);
  });

  it("skips deprecated models in top-N preview", () => {
    const live = subject({ inferenceId: "acme/live" });
    const dead = subject({ inferenceId: "acme/dead", status: "deprecated" });
    const result = rankTopNForCategory([live, dead], "text-generation", profile, {
      now,
    });
    expect(result.totalMatching).toBe(1);
    expect(result.models[0]?.subject.inferenceId).toBe("acme/live");
  });
});
