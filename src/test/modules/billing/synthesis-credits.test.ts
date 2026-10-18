import { describe, expect, it } from "vitest";
import { estimateSynthesisCredits } from "../../../lib/features/billing/workflows/accounts/credit-costs";

describe("estimateSynthesisCredits", () => {
  it("estimates goldens and document parsing costs", () => {
    const credits = estimateSynthesisCredits({
      contextCount: 3,
      documentCount: 2,
      maxGoldensPerContext: 2,
    });
    // 3 * 2 * 2 + 2 * 1 = 14
    expect(credits).toBe(14);
  });
});
