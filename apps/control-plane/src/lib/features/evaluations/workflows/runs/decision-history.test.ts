import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { decisionStatusOf } from "./decision-history.service";

const proposal = (status: "proposed" | "approved" | "rejected") => ({
  modelId: "m1",
  tier: "balanced" as const,
  status,
  proposedAt: new Date(),
  proposedBy: new ObjectId(),
});
const champion = {
  modelId: "m1",
  tier: "balanced" as const,
  acceptedAt: new Date(),
  acceptedBy: new ObjectId(),
};

describe("decisionStatusOf", () => {
  it("is recorded when there is no approval workflow data", () => {
    expect(decisionStatusOf({})).toBe("recorded");
  });
  it("is proposed while a proposal is pending, even over an older champion", () => {
    expect(decisionStatusOf({ championProposal: proposal("proposed") })).toBe("proposed");
    expect(decisionStatusOf({ championSelection: champion, championProposal: proposal("proposed") })).toBe("proposed");
  });
  it("is approved once a champion exists (including legacy champions)", () => {
    expect(decisionStatusOf({ championSelection: champion })).toBe("approved");
    expect(decisionStatusOf({ championSelection: champion, championProposal: proposal("approved") })).toBe("approved");
  });
  it("is rejected when the latest proposal was rejected and nothing is approved", () => {
    expect(decisionStatusOf({ championProposal: proposal("rejected") })).toBe("rejected");
  });
});
