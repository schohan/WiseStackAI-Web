import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import { normalizeOrganizationPlan } from "../../../../modules/organization/organization.schema";
import { CUSTOMER_PLANS, getPlanTierConfig } from "./plan-config";

/** Self-serve plans available in mock checkout (demo / dev). */
export const MOCK_SELF_SERVE_PLANS: OrganizationPlan[] = [
  "free",
  "starter",
  "growth",
];

export interface MockPlanTierOption {
  plan: OrganizationPlan;
  name: string;
  maxWorkspaces: number;
  priceUsdMonthly: number | null;
  contactSales: boolean;
}

export function getMaxWorkspacesForPlan(plan: string): number {
  return getPlanTierConfig(plan).maxWorkspaces;
}

/** Human-readable cap; -1 → "Unlimited". */
export function formatTierLimit(limit: number | null | undefined): string {
  if (limit == null) return "—";
  return limit === -1 ? "Unlimited" : limit.toLocaleString();
}

export function getMockPlanTierOptions(): MockPlanTierOption[] {
  return CUSTOMER_PLANS.map((plan) => {
    const tier = getPlanTierConfig(plan);
    return {
      plan,
      name: tier.name,
      maxWorkspaces: tier.maxWorkspaces,
      priceUsdMonthly: tier.priceUsdMonthly,
      contactSales: tier.contactSales,
    };
  });
}

export function isMockSelfServePlan(
  plan: string,
): plan is (typeof MOCK_SELF_SERVE_PLANS)[number] {
  return MOCK_SELF_SERVE_PLANS.includes(
    normalizeOrganizationPlan(plan) as (typeof MOCK_SELF_SERVE_PLANS)[number],
  );
}

export { PLAN_TIER_CONFIG } from "./plan-config";
