import { describe, expect, it } from "vitest";
import { estimateTrialCredits } from "../../../lib/modules/billing/credit-costs";

describe("estimateTrialCredits", () => {
  it("charges one credit per model", () => {
    expect(estimateTrialCredits(10)).toBe(10);
    expect(estimateTrialCredits(0)).toBe(0);
  });
});
