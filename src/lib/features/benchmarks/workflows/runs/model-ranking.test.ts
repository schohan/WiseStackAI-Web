import { describe, expect, it } from "vitest";
import { assignModelRanks, rankingMetrics } from "./model-ranking";

describe("assignModelRanks", () => {
  it("ranks routing models by whole tickets passed", () => {
    const ranked = assignModelRanks([
      { modelId: "more-misroutes", scores: { routing_ticket_pass: 0.7, routing_valid_output: 1 }, cost: 1, latencyMs: 10 },
      { modelId: "more-passes", scores: { routing_ticket_pass: 0.8, routing_valid_output: 0.8 }, cost: 1, latencyMs: 10 },
    ]);
    expect(ranked.map((row) => row.modelId)).toEqual(["more-passes", "more-misroutes"]);
  });
  it("ranks on factual correctness, then cost, and leaves the judge unranked", () => {
    const ranked = assignModelRanks(
      [
        { modelId: "cheap-wrong", scores: { factual_correctness: 0.4, faithfulness: 1 }, cost: 0.1, latencyMs: 10 },
        { modelId: "costly-right", scores: { factual_correctness: 0.9, faithfulness: 0 }, cost: 5, latencyMs: 10 },
        { modelId: "judge", scores: { factual_correctness: 1 }, cost: 0, latencyMs: 1 },
      ],
      "judge",
    );
    expect(ranked.map((row) => [row.modelId, row.rank, row.selfJudged])).toEqual([
      ["costly-right", 1, false],
      ["cheap-wrong", 2, false],
      ["judge", 0, true],
    ]);
  });

  it("breaks a quality tie on lower cost, then lower latency", () => {
    const ranked = assignModelRanks([
      { modelId: "slow", scores: { accuracy: 0.8 }, cost: 1, latencyMs: 400 },
      { modelId: "fast", scores: { accuracy: 0.8 }, cost: 1, latencyMs: 50 },
      { modelId: "cheaper", scores: { accuracy: 0.8 }, cost: 0.2, latencyMs: 900 },
    ]);
    expect(ranked.map((row) => row.modelId)).toEqual(["cheaper", "fast", "slow"]);
  });

  it("puts an unknown cost after any known one in a tie", () => {
    const ranked = assignModelRanks([
      { modelId: "router", scores: { accuracy: 0.8 }, cost: null, latencyMs: 1 },
      { modelId: "dear", scores: { accuracy: 0.8 }, cost: 9, latencyMs: 900 },
      { modelId: "better-router", scores: { accuracy: 0.9 }, cost: null, latencyMs: 900 },
    ]);
    expect(ranked.map((row) => row.modelId)).toEqual(["better-router", "dear", "router"]);
  });
});

describe("rankingMetrics", () => {
  it("names the one score that decides, or those averaged", () => {
    expect(rankingMetrics(["accuracy", "factual_correctness", "rubric_score"])).toEqual(["rubric_score"]);
    expect(rankingMetrics(["accuracy", "faithfulness"])).toEqual(["accuracy"]);
  });

  it("is empty when nothing chosen can rank", () => {
    expect(rankingMetrics(["answer_relevancy", "label_match"])).toEqual([]);
  });
});
