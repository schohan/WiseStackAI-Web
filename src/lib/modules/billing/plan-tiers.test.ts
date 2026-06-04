import { describe, it, expect } from "vitest";
import {
  formatTierLimit,
  getMaxWorkspacesForPlan,
  getMockPlanTierOptions,
  isMockSelfServePlan,
} from "./plan-tiers.js";

describe("plan-tiers", () => {
  it("formatTierLimit shows Unlimited for -1", () => {
    expect(formatTierLimit(-1)).toBe("Unlimited");
    expect(formatTierLimit(3)).toBe("3");
  });

  it("getMaxWorkspacesForPlan matches TIER_LIMITS", () => {
    expect(getMaxWorkspacesForPlan("free")).toBe(3);
    expect(getMaxWorkspacesForPlan("team")).toBe(-1);
  });

  it("mock self-serve plans exclude enterprise", () => {
    expect(isMockSelfServePlan("team")).toBe(true);
    expect(isMockSelfServePlan("enterprise")).toBe(false);
  });

  it("getMockPlanTierOptions includes workspace caps", () => {
    const free = getMockPlanTierOptions().find((t) => t.plan === "free");
    expect(free?.maxWorkspaces).toBe(3);
  });
});
