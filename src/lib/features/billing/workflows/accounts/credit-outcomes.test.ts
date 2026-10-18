import { describe, expect, it } from "vitest";
import {
  creditsToEvalRuns,
  creditsToMonitoredInteractions,
  formatCreditOutcomes,
} from "./credit-outcomes";

describe("credit-outcomes", () => {
  it("creditsToEvalRuns uses default 1000 samples × 1 model", () => {
    expect(creditsToEvalRuns(10_000)).toBe(10);
    expect(creditsToEvalRuns(100_000)).toBe(100);
  });

  it("creditsToMonitoredInteractions uses 0.1 credits per interaction", () => {
    expect(creditsToMonitoredInteractions(100_000)).toBe(1_000_000);
    expect(creditsToMonitoredInteractions(10_000)).toBe(100_000);
  });

  it("formatCreditOutcomes returns both equivalents", () => {
    const o = formatCreditOutcomes(100_000);
    expect(o.evalRuns).toBe(100);
    expect(o.monitoredInteractions).toBe(1_000_000);
    expect(o.shortSummary).toContain("100 evaluation runs");
    expect(o.shortSummary).toContain("1.0 million monitored interactions");
  });
});
