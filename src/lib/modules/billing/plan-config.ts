import type { OrganizationPlan } from "../organization/organization.schema";
import { normalizeOrganizationPlan } from "../organization/organization.schema";

/** One-time credits seeded on free org creation. */
export const FREE_SEED_CREDITS = 1_000;

/** Customer-facing plan tiers (4 plans). Workspace cap is the only plan restriction. */
export interface PlanTierConfig {
  name: string;
  /** Max scenario workspaces; -1 = unlimited. */
  maxWorkspaces: number;
  priceUsdMonthly: number | null;
  contactSales: boolean;
}

export const PLAN_WORKSPACE_LIMITS: Record<
  "free" | "starter" | "growth" | "enterprise",
  number
> = {
  free: 1,
  starter: 5,
  growth: 50,
  enterprise: -1,
};

export const PLAN_TIER_CONFIG: Record<OrganizationPlan, PlanTierConfig> = {
  free: {
    name: "Free",
    maxWorkspaces: PLAN_WORKSPACE_LIMITS.free,
    priceUsdMonthly: 0,
    contactSales: false,
  },
  starter: {
    name: "Starter",
    maxWorkspaces: PLAN_WORKSPACE_LIMITS.starter,
    priceUsdMonthly: 99,
    contactSales: false,
  },
  growth: {
    name: "Growth",
    maxWorkspaces: PLAN_WORKSPACE_LIMITS.growth,
    priceUsdMonthly: 499,
    contactSales: false,
  },
  /** @deprecated Legacy tier — normalized to growth on read. */
  business: {
    name: "Growth",
    maxWorkspaces: PLAN_WORKSPACE_LIMITS.growth,
    priceUsdMonthly: 499,
    contactSales: false,
  },
  enterprise: {
    name: "Enterprise",
    maxWorkspaces: PLAN_WORKSPACE_LIMITS.enterprise,
    priceUsdMonthly: null,
    contactSales: true,
  },
};

/** Plans shown in billing UI and self-serve checkout. */
export const CUSTOMER_PLANS: OrganizationPlan[] = [
  "free",
  "starter",
  "growth",
  "enterprise",
];

export function getPlanTierConfig(plan: string): PlanTierConfig {
  return PLAN_TIER_CONFIG[normalizeOrganizationPlan(plan)];
}

export function getPlanDisplayName(plan: string): string {
  return getPlanTierConfig(plan).name;
}

/** Recurring credits included with each paid plan (granted on subscribe / plan change). */
export const PLAN_MONTHLY_CREDITS: Record<OrganizationPlan, number> = {
  free: 0,
  starter: 10_000,
  growth: 100_000,
  business: 500_000,
  enterprise: 0,
};

export function getMonthlyCreditAllowance(plan: string): number {
  return PLAN_MONTHLY_CREDITS[normalizeOrganizationPlan(plan)] ?? 0;
}

export const SELF_SERVE_PLANS: OrganizationPlan[] = [
  "free",
  "starter",
  "growth",
];

export const PAID_PLANS: OrganizationPlan[] = [
  "starter",
  "growth",
  "enterprise",
];

/** @deprecated Drift access is credit-metered; plan gate lives in drift-access. */
export const DRIFT_ENABLED_PLANS: OrganizationPlan[] = [
  "growth",
  "enterprise",
];

export function isDriftEnabledForPlan(plan: string): boolean {
  return DRIFT_ENABLED_PLANS.includes(normalizeOrganizationPlan(plan));
}
