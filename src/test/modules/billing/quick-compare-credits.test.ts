import { describe, expect, it } from "vitest";
import { estimateQuickCompareCredits } from "../../../lib/features/billing/workflows/accounts/credit-costs";

describe("estimateQuickCompareCredits", () => {
  it("charges one credit per model", () => {
    expect(estimateQuickCompareCredits(10)).toBe(10);
    expect(estimateQuickCompareCredits(0)).toBe(0);
  });
});
