import { describe, expect, it } from "vitest";
import {
  creditsToEvalRuns,
  creditsToQuickCompareAnswers,
  formatCreditOutcomes,
} from "./credit-outcomes";

describe("credit-outcomes", () => {
  it("creditsToEvalRuns uses default 1000 samples × 1 model", () => {
    expect(creditsToEvalRuns(10_000)).toBe(10);
    expect(creditsToEvalRuns(100_000)).toBe(100);
  });

  it("a Quick Compare answer costs one credit", () => {
    expect(creditsToQuickCompareAnswers(10_000)).toBe(10_000);
  });

  it("describes a balance only by what credits are charged for", () => {
    const o = formatCreditOutcomes(299_772);
    expect(o).toMatchObject({ evalRuns: 299, quickCompareAnswers: 299_772 });
    expect(o.shortSummary).toBe("≈ 299 benchmark runs of 1,000 answers, or 299,772 Quick Compare answers");
    expect(formatCreditOutcomes(0).shortSummary).toBe("No credits remaining");
  });
});
