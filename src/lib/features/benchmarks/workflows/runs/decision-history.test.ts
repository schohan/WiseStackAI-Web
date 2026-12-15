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
const approvedModel = {
  modelId: "m1",
  tier: "balanced" as const,
  acceptedAt: new Date(),
  acceptedBy: new ObjectId(),
};

describe("decisionStatusOf", () => {
  it("is recorded when there is no approval workflow data", () => {
    expect(decisionStatusOf({})).toBe("recorded");
  });
  it("is proposed while a proposal is pending, even over an older approved model", () => {
    expect(decisionStatusOf({ recommendation: proposal("proposed") })).toBe("proposed");
    expect(decisionStatusOf({ approvedModel: approvedModel, recommendation: proposal("proposed") })).toBe("proposed");
  });
  it("is approved once an approved model exists (including legacy approved models)", () => {
    expect(decisionStatusOf({ approvedModel: approvedModel })).toBe("approved");
    expect(decisionStatusOf({ approvedModel: approvedModel, recommendation: proposal("approved") })).toBe("approved");
  });
  it("is rejected when the latest proposal was rejected and nothing is approved", () => {
    expect(decisionStatusOf({ recommendation: proposal("rejected") })).toBe("rejected");
  });
});
