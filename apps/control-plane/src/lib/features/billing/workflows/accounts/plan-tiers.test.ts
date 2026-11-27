import { describe, it, expect } from "vitest";
import {
  formatTierLimit,
  getMaxWorkspacesForPlan,
  getMockPlanTierOptions,
  isMockSelfServePlan,
} from "./plan-tiers.js";
import {
  getMonthlyCreditAllowance,
  isDriftEnabledForPlan,
  PLAN_MONTHLY_CREDITS,
} from "./plan-config.js";

describe("plan-tiers", () => {
  it("formatTierLimit shows Unlimited for -1", () => {
    expect(formatTierLimit(-1)).toBe("Unlimited");
    expect(formatTierLimit(3)).toBe("3");
    expect(formatTierLimit(undefined)).toBe("—");
  });

  it("getMaxWorkspacesForPlan reads from plan config", () => {
    expect(getMaxWorkspacesForPlan("free")).toBe(1);
    expect(getMaxWorkspacesForPlan("starter")).toBe(5);
    expect(getMaxWorkspacesForPlan("growth")).toBe(50);
    expect(getMaxWorkspacesForPlan("enterprise")).toBe(-1);
  });

  it("mock self-serve plans exclude enterprise", () => {
    expect(isMockSelfServePlan("starter")).toBe(true);
    expect(isMockSelfServePlan("enterprise")).toBe(false);
  });

  it("getMockPlanTierOptions lists four customer plans", () => {
    const options = getMockPlanTierOptions();
    expect(options.map((t) => t.plan)).toEqual([
      "free",
      "starter",
      "growth",
      "enterprise",
    ]);
    expect(options.find((t) => t.plan === "free")?.maxWorkspaces).toBe(1);
  });

  it("enables drift on every plan except free", () => {
    expect(isDriftEnabledForPlan("free")).toBe(false);
    expect(isDriftEnabledForPlan("starter")).toBe(true);
    expect(isDriftEnabledForPlan("team")).toBe(true);
    expect(isDriftEnabledForPlan("growth")).toBe(true);
    expect(isDriftEnabledForPlan("business")).toBe(true);
    expect(isDriftEnabledForPlan("platform")).toBe(true);
    expect(isDriftEnabledForPlan("enterprise")).toBe(true);
  });

  it("getMonthlyCreditAllowance matches plan credit pools", () => {
    expect(getMonthlyCreditAllowance("free")).toBe(PLAN_MONTHLY_CREDITS.free);
    expect(getMonthlyCreditAllowance("starter")).toBe(10_000);
    expect(getMonthlyCreditAllowance("growth")).toBe(100_000);
    expect(getMonthlyCreditAllowance("enterprise")).toBe(0);
  });
});
