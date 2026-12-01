import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { evaluateCostGuardrail } from "./cost-guardrail.service";
import {
  buildConsolidationSignals,
  type PortfolioWorkspace,
} from "./portfolio-planning.service";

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

  it("reports shared approved models and requirement overlap without claiming discounts", () => {
    const workspaces = [
      workspace("Support", "chat", "model-1"),
      workspace("Sales", "chat", "model-1"),
    ];
    const signals = buildConsolidationSignals(workspaces);

    expect(signals.map((signal) => signal.kind)).toEqual([
      "shared_approved_model",
      "similar_requirements",
    ]);
    expect(
      signals.every((signal) =>
        signal.disclaimer.toLowerCase().includes("not assumed"),
      ),
    ).toBe(true);
  });
});

function workspace(
  name: string,
  taskType: string,
  modelId: string,
): PortfolioWorkspace {
  return {
    workspaceId: new ObjectId().toString(),
    workspaceName: name,
    teamId: null,
    teamName: null,
    owner: { userId: new ObjectId().toString(), label: null },
    taskType,
    approvedModel: {
      benchmarkId: new ObjectId().toString(),
      modelId,
      modelName: "Shared model",
      providerId: new ObjectId().toString(),
      tier: "balanced",
    },
    workloadProfile: null,
    effectiveGuardrail: null,
    projectedEconomics: null,
    observedTestRunEconomics: null,
    optimizationAlternatives: [],
  };
}
