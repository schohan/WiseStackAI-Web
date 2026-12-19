import { describe, expect, it } from "vitest";
import { LLM_JUDGE_METRIC_IDS } from "../../../benchmarks/workflows/runs/benchmark.schema";
import { JUDGE_METRIC_IDS } from "../../../benchmarks/workflows/runtime/metric-ids";
import { estimateBenchmarkCredits, evalChecksFromMetrics } from "./credit-costs";

describe("benchmark credits", () => {
  it("prices every score the judge gives, and knows the same ones as the run", () => {
    expect([...JUDGE_METRIC_IDS].sort()).toEqual([...LLM_JUDGE_METRIC_IDS].sort());
    for (const metric of LLM_JUDGE_METRIC_IDS) {
      expect(estimateBenchmarkCredits(2, 40, evalChecksFromMetrics([metric])), metric).toBe(120);
    }
  });

  it("charges for the judge once however many of its scores are chosen", () => {
    expect(estimateBenchmarkCredits(2, 40, evalChecksFromMetrics(["rubric_score", "citation_accuracy", "accuracy"]))).toBe(120);
    expect(estimateBenchmarkCredits(2, 40, evalChecksFromMetrics(["accuracy"]))).toBe(80);
  });
});
