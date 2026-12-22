import { describe, expect, it } from "vitest";
import { withinBenchmarkLimits } from "../workflows/runs/benchmark.service";

const entry = (over: Partial<Parameters<typeof withinBenchmarkLimits>[0]> = {}) => ({
  avgLatency: 800,
  totalCost: 0.5,
  completedCalls: 100,
  model: { pricing: { input1kTokens: 0.001, output1kTokens: 0.002, currency: "USD" } },
  ...over,
});

const workload = {
  scenarios: {
    base: {
      requestsPerPeriod: 1000,
      requestPeriod: "day" as const,
      inputTokensPerRequest: 1000,
      outputTokensPerRequest: 500,
      daysPerMonth: 30,
    },
  },
};

describe("withinBenchmarkLimits", () => {
  it("passes everything with no limits", () => {
    expect(withinBenchmarkLimits(entry(), undefined, null)).toBe(true);
    expect(withinBenchmarkLimits(entry(), { maxBudget: {} }, null)).toBe(true);
  });

  it("checks measured average latency, failing when it was not measured", () => {
    expect(withinBenchmarkLimits(entry(), { maxAvgLatencyMs: 1000 }, null)).toBe(true);
    expect(withinBenchmarkLimits(entry(), { maxAvgLatencyMs: 500 }, null)).toBe(false);
    expect(withinBenchmarkLimits(entry({ avgLatency: null }), { maxAvgLatencyMs: 1000 }, null)).toBe(false);
    expect(withinBenchmarkLimits(entry({ avgLatency: null }), { maxAvgLatencyMs: null }, null)).toBe(true);
  });

  it("checks measured cost per request", () => {
    // 0.5 USD over 100 calls is 0.005 per call.
    expect(withinBenchmarkLimits(entry(), { maxBudget: { perRequestUsd: 0.01 } }, null)).toBe(true);
    expect(withinBenchmarkLimits(entry(), { maxBudget: { perRequestUsd: 0.001 } }, null)).toBe(false);
    expect(withinBenchmarkLimits(entry({ totalCost: null }), { maxBudget: { perRequestUsd: 0.01 } }, null)).toBe(false);
  });

  it("fails a monthly budget for a model with no fixed price", () => {
    const router = entry({ model: { pricing: { input1kTokens: -1000, output1kTokens: -1000 } } });
    expect(withinBenchmarkLimits(router, { maxBudget: { monthlyUsd: 100 } }, workload)).toBe(false);
  });

  it("projects a monthly budget from the workload, failing without one", () => {
    // 30,000 requests a month at 0.001 + 0.001 USD each is 60 USD.
    expect(withinBenchmarkLimits(entry(), { maxBudget: { monthlyUsd: 100 } }, workload)).toBe(true);
    expect(withinBenchmarkLimits(entry(), { maxBudget: { monthlyUsd: 10 } }, workload)).toBe(false);
    expect(withinBenchmarkLimits(entry(), { maxBudget: { monthlyUsd: 100 } }, null)).toBe(false);
  });
});
