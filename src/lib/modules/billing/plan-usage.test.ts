import { describe, it, expect } from "vitest";
import { buildPlanUsageItems } from "./plan-usage.js";
import { resolveEffectiveLimits, TIER_LIMITS } from "./billing.schema.js";

describe("buildPlanUsageItems", () => {
  it("marks workspace limit at capacity", () => {
    const limits = TIER_LIMITS.free;
    const items = buildPlanUsageItems(limits, {
      maxSeats: 1,
      maxTeams: 1,
      maxProjectsPerTeam: 0,
      maxWorkspaces: 1,
      maxGoldenDatasets: 0,
      maxDatasetStorageMb: 0,
      maxEvaluationsPerMonth: 2,
      maxRecommendationsPerMonth: 0,
      maxMonitoredEvals: 0,
    });

    const workspaces = items.find((i) => i.key === "maxWorkspaces");
    expect(workspaces?.atLimit).toBe(true);
    expect(workspaces?.percentUsed).toBe(100);
  });

  it("fills missing keys from tier when stored limits are partial", () => {
    const partial = resolveEffectiveLimits("free", {
      maxSeats: 5,
    } as Parameters<typeof resolveEffectiveLimits>[1]);
    expect(partial.maxWorkspaces).toBe(1);
    expect(partial.maxTeams).toBe(-1);

    const items = buildPlanUsageItems(TIER_LIMITS.free, {
      maxSeats: 2,
      maxTeams: 1,
      maxProjectsPerTeam: 0,
      maxWorkspaces: 1,
      maxGoldenDatasets: 0,
      maxDatasetStorageMb: 0,
      maxEvaluationsPerMonth: 0,
      maxRecommendationsPerMonth: 0,
      maxMonitoredEvals: 0,
    });
    const teams = items.find((i) => i.key === "maxTeams");
    expect(teams?.limit).toBe(-1);
    expect(String(teams?.limit)).not.toBe("undefined");
  });

  it("treats unlimited limits as not at limit", () => {
    const limits = TIER_LIMITS.starter;
    const items = buildPlanUsageItems(limits, {
      maxSeats: 5,
      maxTeams: 2,
      maxProjectsPerTeam: 0,
      maxWorkspaces: 4,
      maxGoldenDatasets: 3,
      maxDatasetStorageMb: 10,
      maxEvaluationsPerMonth: 10,
      maxRecommendationsPerMonth: 0,
      maxMonitoredEvals: 0,
    });

    const workspaces = items.find((i) => i.key === "maxWorkspaces");
    expect(workspaces?.limit).toBe(5);
    expect(workspaces?.atLimit).toBe(false);
  });
});
