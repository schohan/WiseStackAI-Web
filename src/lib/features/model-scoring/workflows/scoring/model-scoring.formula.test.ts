import { describe, expect, it } from "vitest";
import {
  clampManualBoost,
  compareScoredModels,
  evidencePoints,
  minMaxNorm,
  percentileRanks,
  rankTopNForCategory,
  robustScale,
  recencyNorm,
  scoreCategoryCohort,
  validateScoringProfile,
} from "./model-scoring.formula";
import {
  DEFAULT_SCORING_PROFILE,
  EVIDENCE_MAX_POINTS,
  MISSING_QUALITY_PRIOR,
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
    contextWindow: "contextWindow" in partial ? (partial.contextWindow ?? null) : 128_000,
    costPer1k: "costPer1k" in partial ? (partial.costPer1k ?? null) : 0.02,
    leaderboardScores: partial.leaderboardScores ?? { mmluPro: 70 },
    generalPerformance: "generalPerformance" in partial ? (partial.generalPerformance ?? null) : 70,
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

  it("ranks by mid-rank percentile and keeps missing values null", () => {
    expect(percentileRanks([10, null, 30, 20])).toEqual([0, null, 1, 0.5]);
    expect(percentileRanks([5, 5])).toEqual([0.5, 0.5]);
    expect(percentileRanks([7])).toEqual([0.5]);
  });

  it("shrinks Quick Compare lift toward neutral with few compares", () => {
    expect(evidencePoints(undefined)).toBe(0);
    const one = evidencePoints({ wins: 1, expected: 1 / 3, compares: 1 });
    const many = evidencePoints({ wins: 10, expected: 10 / 3, compares: 10 });
    expect(one).toBeGreaterThan(0);
    expect(many).toBeGreaterThan(one);
    expect(many).toBeLessThan(EVIDENCE_MAX_POINTS);
    expect(evidencePoints({ wins: 0, expected: 5, compares: 15 })).toBeLessThan(0);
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

  it("scores a model without benchmarks as lower quartile, not average", () => {
    const measured = [20, 40, 60, 80].map((v) =>
      subject({
        inferenceId: `acme/m${v}`,
        leaderboardScores: { mmluPro: v, artificialAnalysisIntelligenceIndex: v },
        generalPerformance: v,
      }),
    );
    const sparse = subject({
      inferenceId: "acme/sparse",
      leaderboardScores: {},
      generalPerformance: null,
    });

    const ranked = scoreCategoryCohort([...measured, sparse], textGen, profile, now);
    expect(ranked).toHaveLength(5);
    const ids = ranked.map((r) => r.subject.inferenceId);
    const sparseRow = ranked.find((r) => r.subject.inferenceId === "acme/sparse")!;
    expect(sparseRow.breakdown.coverage).toBe(0);
    expect(sparseRow.breakdown.perf).toBe(MISSING_QUALITY_PRIOR);
    expect(ranked.find((r) => r.subject.inferenceId === "acme/m20")!.breakdown.coverage).toBe(1);
    // Below the measured median, above the weakest measured model.
    expect(ids.indexOf("acme/sparse")).toBe(3);
  });

  it("counts the Intelligence Index once, even when a saved profile lists it as a bench key", () => {
    const legacy = validateScoringProfile({
      categoryLeaderboardScoreKeys: {
        "text-generation": ["artificialAnalysisIntelligenceIndex", "mmluPro"],
      },
    });
    const a = subject({
      inferenceId: "acme/a",
      leaderboardScores: { artificialAnalysisIntelligenceIndex: 90 },
      generalPerformance: 90,
    });
    const b = subject({
      inferenceId: "acme/b",
      leaderboardScores: { artificialAnalysisIntelligenceIndex: 10 },
      generalPerformance: 10,
    });
    const ranked = scoreCategoryCohort([a, b], textGen, legacy, now);
    const top = ranked[0]!;
    expect(top.subject.inferenceId).toBe("acme/a");
    // No bench key present → the index stands in for bench; it is not averaged in twice.
    expect(top.breakdown.perf).toBe(1);
    expect(top.breakdown.bench).toBe(1);
    expect(top.breakdown.coverage).toBe(0.5);
    const withBench = scoreCategoryCohort(
      [
        { ...a, leaderboardScores: { ...a.leaderboardScores, mmluPro: 10 } },
        { ...b, leaderboardScores: { ...b.leaderboardScores, mmluPro: 90 } },
      ],
      textGen,
      legacy,
      now,
    );
    // Once a real bench exists, bench reflects mmluPro alone.
    expect(withBench.find((r) => r.subject.inferenceId === "acme/a")!.breakdown.bench).toBe(0);
  });

  it("averages benchmarks on different scales by percentile", () => {
    // ifBench on 0–1, mmluPro on 0–100: x leads one, y leads the other → tie.
    const x = subject({
      inferenceId: "acme/x",
      leaderboardScores: { mmluPro: 90, ifBench: 0.2 },
      generalPerformance: null,
    });
    const y = subject({
      inferenceId: "acme/y",
      leaderboardScores: { mmluPro: 10, ifBench: 0.8 },
      generalPerformance: null,
    });
    const ranked = scoreCategoryCohort([x, y], textGen, profile, now);
    expect(ranked[0]!.breakdown.bench).toBe(0.5);
    expect(ranked[1]!.breakdown.bench).toBe(0.5);
  });

  it("gives a free model the best cost and an unknown price the median", () => {
    const free = subject({ inferenceId: "acme/free", costPer1k: 0 });
    const cheap = subject({ inferenceId: "acme/cheap", costPer1k: 0.001 });
    const pricey = subject({ inferenceId: "acme/pricey", costPer1k: 0.1 });
    const unknown = subject({ inferenceId: "acme/unknown", costPer1k: null });
    const ranked = scoreCategoryCohort([free, cheap, pricey, unknown], textGen, profile, now);
    const cost = (id: string) => ranked.find((r) => r.subject.inferenceId === id)!.breakdown.cost;
    expect(cost("acme/free")).toBe(0);
    expect(cost("acme/unknown")).toBeCloseTo(0.5, 4);
    expect(cost("acme/cheap")).toBeLessThan(cost("acme/pricey"));
  });

  it("does not let one huge context window flatten the rest", () => {
    const contexts = [8_000, 32_000, 128_000, 200_000, 2_000_000];
    const scaled = robustScale(contexts);
    // Linear min-max would put 128K at ~0.06; log scale keeps it mid-range.
    expect(scaled[2]).toBeGreaterThan(0.4);
    expect(scaled[0]).toBe(0);
    expect(scaled[4]).toBe(1);
  });

  it("adds Quick Compare evidence and keeps the score within 0–100", () => {
    const winner = subject({ inferenceId: "acme/winner" });
    const loser = subject({ inferenceId: "acme/loser" });
    const evidence = {
      "text-generation": {
        "acme/winner": { wins: 10, expected: 5, compares: 10 },
        "acme/loser": { wins: 0, expected: 5, compares: 10 },
      },
    };
    const ranked = scoreCategoryCohort([loser, winner], textGen, profile, now, evidence);
    expect(ranked[0]!.subject.inferenceId).toBe("acme/winner");
    expect(ranked[0]!.breakdown.evidence).toBeGreaterThan(0);
    expect(ranked[1]!.breakdown.evidence).toBeLessThan(0);
    for (const row of ranked) {
      expect(row.computedScore).toBeGreaterThanOrEqual(0);
      expect(row.computedScore).toBeLessThanOrEqual(100);
    }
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
