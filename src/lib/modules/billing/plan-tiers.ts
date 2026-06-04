import type { OrganizationPlan } from "../organization/organization.schema";
import { TIER_LIMITS } from "./billing.schema";

/** Self-serve plans available in mock checkout (demo / dev). */
export const MOCK_SELF_SERVE_PLANS: OrganizationPlan[] = [
  "free",
  "team",
  "platform",
];

export interface MockPlanTierOption {
  plan: OrganizationPlan;
  name: string;
  maxWorkspaces: number;
  maxSeats: number;
  maxEvaluationsPerMonth: number;
  /** Display monthly price (USD); not charged in mock flow. */
  priceUsdMonthly: number | null;
  contactSales: boolean;
}

export function getMaxWorkspacesForPlan(plan: OrganizationPlan): number {
  return TIER_LIMITS[plan].maxWorkspaces;
}

/** Human-readable cap; -1 → "Unlimited". */
export function formatTierLimit(limit: number): string {
  return limit === -1 ? "Unlimited" : limit.toLocaleString();
}

export function getMockPlanTierOptions(): MockPlanTierOption[] {
  return [
    {
      plan: "free",
      name: "Free",
      maxWorkspaces: TIER_LIMITS.free.maxWorkspaces,
      maxSeats: TIER_LIMITS.free.maxSeats,
      maxEvaluationsPerMonth: TIER_LIMITS.free.maxEvaluationsPerMonth,
      priceUsdMonthly: 0,
      contactSales: false,
    },
    {
      plan: "team",
      name: "Team",
      maxWorkspaces: TIER_LIMITS.team.maxWorkspaces,
      maxSeats: TIER_LIMITS.team.maxSeats,
      maxEvaluationsPerMonth: TIER_LIMITS.team.maxEvaluationsPerMonth,
      priceUsdMonthly: 99,
      contactSales: false,
    },
    {
      plan: "platform",
      name: "Platform",
      maxWorkspaces: TIER_LIMITS.platform.maxWorkspaces,
      maxSeats: TIER_LIMITS.platform.maxSeats,
      maxEvaluationsPerMonth: TIER_LIMITS.platform.maxEvaluationsPerMonth,
      priceUsdMonthly: 299,
      contactSales: false,
    },
    {
      plan: "enterprise",
      name: "Enterprise",
      maxWorkspaces: TIER_LIMITS.enterprise.maxWorkspaces,
      maxSeats: TIER_LIMITS.enterprise.maxSeats,
      maxEvaluationsPerMonth: TIER_LIMITS.enterprise.maxEvaluationsPerMonth,
      priceUsdMonthly: null,
      contactSales: true,
    },
  ];
}

export function isMockSelfServePlan(
  plan: string,
): plan is (typeof MOCK_SELF_SERVE_PLANS)[number] {
  return MOCK_SELF_SERVE_PLANS.includes(plan as OrganizationPlan);
}
