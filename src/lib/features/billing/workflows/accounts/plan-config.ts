import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import { normalizeOrganizationPlan } from "../../../../modules/organization/organization.schema";
import { PAID_PLAN_CATALOG } from "./catalog";

/** One-time credits seeded on free org creation. */
export const FREE_SEED_CREDITS = 1_000;

/** Customer-facing plan tiers (4 plans). Project cap is the only plan restriction. */
export interface PlanTierConfig {
  name: string;
  /** Max projects; -1 = unlimited. */
  maxProjects: number;
  priceUsdMonthly: number | null;
  contactSales: boolean;
}

export const PLAN_PROJECT_LIMITS: Record<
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
    maxProjects: PLAN_PROJECT_LIMITS.free,
    priceUsdMonthly: 0,
    contactSales: false,
  },
  starter: {
    name: "Starter",
    maxProjects: PLAN_PROJECT_LIMITS.starter,
    priceUsdMonthly: PAID_PLAN_CATALOG.starter.priceUsd,
    contactSales: false,
  },
  growth: {
    name: "Growth",
    maxProjects: PLAN_PROJECT_LIMITS.growth,
    priceUsdMonthly: PAID_PLAN_CATALOG.growth.priceUsd,
    contactSales: false,
  },
  /** @deprecated Legacy tier — normalized to growth on read. */
  business: {
    name: "Growth",
    maxProjects: PLAN_PROJECT_LIMITS.growth,
    priceUsdMonthly: PAID_PLAN_CATALOG.growth.priceUsd,
    contactSales: false,
  },
  enterprise: {
    name: "Enterprise",
    maxProjects: PLAN_PROJECT_LIMITS.enterprise,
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

/** Recurring credits included with each paid plan (added each time a month is paid). */
export const PLAN_MONTHLY_CREDITS: Record<OrganizationPlan, number> = {
  free: 0,
  starter: PAID_PLAN_CATALOG.starter.credits,
  growth: PAID_PLAN_CATALOG.growth.credits,
  business: PAID_PLAN_CATALOG.growth.credits,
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

/** Paid plans. Drift is credit-metered and excluded on Free. */
export const DRIFT_ENABLED_PLANS: OrganizationPlan[] = [...PAID_PLANS];

export function isDriftEnabledForPlan(plan: string): boolean {
  return DRIFT_ENABLED_PLANS.includes(normalizeOrganizationPlan(plan));
}
