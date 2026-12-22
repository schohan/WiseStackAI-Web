import { describe, expect, it } from "vitest";
import { evaluateCostGuardrail } from "./cost-guardrail.service";
import type { ProjectMatchResult } from "../../../../modules/projects/project.schema";
import { cheaperAlternatives } from "./portfolio-planning.service";

describe("portfolio cost guardrails", () => {
  it("warns for exceeded and unavailable constrained economics", () => {
    const warnings = evaluateCostGuardrail(
      {
        maxProjectedMonthlyUsd: 100,
        maxCostPerRequestUsd: 0.01,
      },
      {
        projectedMonthlyCostUsd: 125,
        projectedCostPerRequestUsd: null,
      },
    );

    expect(warnings).toEqual([
      expect.objectContaining({
        metric: "projected_monthly",
        actualUsd: 125,
        limitUsd: 100,
      }),
      expect.objectContaining({
        metric: "cost_per_request",
        actualUsd: null,
        limitUsd: 0.01,
      }),
    ]);
  });

  it("does not warn when projected costs are within limits", () => {
    expect(
      evaluateCostGuardrail(
        {
          maxProjectedMonthlyUsd: 100,
          maxCostPerRequestUsd: 0.01,
        },
        {
          projectedMonthlyCostUsd: 99,
          projectedCostPerRequestUsd: 0.009,
        },
      ),
    ).toEqual([]);
  });
});

describe("cheaper alternatives", () => {
  // 1,000 requests of 1,000 tokens in and none out: the monthly cost is the input price x 1,000.
  const workload = {
    requestsPerPeriod: 1_000, requestPeriod: "month" as const,
    inputTokensPerRequest: 1_000, outputTokensPerRequest: 0, daysPerMonth: 30,
  };
  const approved = { modelId: "approved", publishedScore: 30, projectedMonthlyCostUsd: 10 };

  it("offers only cheaper models that score at least as high, cheapest first", () => {
    const found = cheaperAlternatives([
      match("approved", 0.001, 30),
      match("dearer", 0.02, 50),
      match("same-price", 0.01, 50),
      match("weaker", 0.001, 29),
      match("unscored", 0.001, null),
      match("free", 0, 40),
      match("router", -1, 40),
      { ...match("batch", 0.001, 40), variant: "batch" },
      match("misses-a-requirement", 0.001, 40, false),
      match("better", 0.004, 40),
      match("equal", 0.002, 30),
    ], approved, workload);

    expect(found?.map((model) => [model.modelId, model.projectedMonthlyCostUsd, model.savingMonthlyUsd])).toEqual([
      ["equal", 2, 8],
      ["better", 4, 6],
    ]);
  });

  it("says it cannot compare without a score or a cost, instead of finding nothing", () => {
    const matches = [match("better", 0.004, 40)];
    expect(cheaperAlternatives(matches, { ...approved, publishedScore: null }, workload)).toBeNull();
    expect(cheaperAlternatives(matches, { ...approved, projectedMonthlyCostUsd: null }, workload)).toBeNull();
    expect(cheaperAlternatives([], approved, workload)).toEqual([]);
  });
});

function match(modelId: string, input1kTokens: number, publishedScore: number | null, meets = true): ProjectMatchResult {
  return {
    modelId, modelName: modelId, providerName: "Provider", fitScore: 100, contextWindow: 8_000, publishedScore, variant: null,
    criteriaMet: {
      taskType: true, performance: true, budget: true, latency: true,
      compliance: true, providers: true, deployment: true, contextWindow: meets,
    },
    pricing: { input1kTokens, output1kTokens: input1kTokens, currency: "USD" },
  };
}
