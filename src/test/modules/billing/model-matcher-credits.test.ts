import { describe, expect, it } from "vitest";
import { estimateModelMatcherCredits } from "../../../lib/modules/billing/credit-costs";

describe("estimateModelMatcherCredits", () => {
  it("charges one credit per model", () => {
    expect(estimateModelMatcherCredits(10)).toBe(10);
    expect(estimateModelMatcherCredits(0)).toBe(0);
  });
});
