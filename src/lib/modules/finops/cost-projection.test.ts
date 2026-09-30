import { describe, expect, it } from "vitest";
import {
  meetsBudget,
  observedTestRunCost,
  platformCredits,
  projectCost,
} from "./cost-projection";

const workload = {
  requestsPerPeriod: 100,
  requestPeriod: "day" as const,
  inputTokensPerRequest: 1_000,
  outputTokensPerRequest: 250,
  daysPerMonth: 30,
};

describe("FinOps cost semantics", () => {
  it("projects asymmetric input and output token costs", () => {
    const result = projectCost(workload, {
      inputUsdPer1kTokens: 0.001,
      outputUsdPer1kTokens: 0.01,
      currency: "USD",
    });

    expect(result.kind).toBe("projected");
    expect(result.requestsPerMonth).toBe(3_000);
    expect(result.projectedCostPerRequestUsd).toBe(0.0035);
    expect(result.projectedMonthlyCostUsd).toBe(10.5);
    expect(result.projectedAnnualCostUsd).toBe(126);
  });

  it("does not turn missing price data into zero cost", () => {
    const result = projectCost(workload, {
      inputUsdPer1kTokens: null,
      outputUsdPer1kTokens: 0.01,
    });

    expect(result.projectedMonthlyCostUsd).toBeNull();
    expect(result.missingPriceData).toEqual(["input_tokens"]);
    expect(result.unsupportedExtras).toContain("cached token pricing");
  });

  it("enforces monthly and per-request budgets from the same projection", () => {
    const result = projectCost(workload, {
      inputUsdPer1kTokens: 0.001,
      outputUsdPer1kTokens: 0.01,
    });

    expect(meetsBudget(result, { monthlyUsd: 11, perRequestUsd: 0.004 })).toBe(true);
    expect(meetsBudget(result, { monthlyUsd: 10.49 })).toBe(false);
    expect(meetsBudget(result, { perRequestUsd: 0.0034 })).toBe(false);
  });

  it("keeps observed test cost and platform credits explicitly separate", () => {
    expect(observedTestRunCost(0.1234567)).toEqual({
      kind: "observed_test_run",
      currency: "USD",
      observedTestRunCostUsd: 0.123457,
    });
    expect(platformCredits(25)).toEqual({
      kind: "platform_credits",
      platformCredits: 25,
    });
  });
});
