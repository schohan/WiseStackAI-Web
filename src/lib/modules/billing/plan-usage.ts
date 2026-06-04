import type { BillingLimits } from "./billing.schema";

export type PlanUsageLimitKey = keyof BillingLimits;

export interface PlanUsageLimitItem {
  key: PlanUsageLimitKey;
  label: string;
  current: number;
  /** -1 means unlimited on the plan */
  limit: number;
  percentUsed: number;
  atLimit: boolean;
  nearLimit: boolean;
}

const LIMIT_LABELS: Record<PlanUsageLimitKey, string> = {
  maxSeats: "Seats",
  maxTeams: "Teams",
  maxProjectsPerTeam: "Projects per team",
  maxWorkspaces: "Workspaces",
  maxGoldenDatasets: "Golden datasets",
  maxDatasetStorageMb: "Dataset storage (MB)",
  maxEvaluationsPerMonth: "Evaluations this month",
  maxRecommendationsPerMonth: "Recommendations this month",
};

/** Limits shown on org admin dashboard (org-scoped; excludes per-team project cap). */
export const DASHBOARD_PLAN_USAGE_KEYS: PlanUsageLimitKey[] = [
  "maxWorkspaces",
  "maxSeats",
  "maxTeams",
  "maxGoldenDatasets",
  "maxDatasetStorageMb",
  "maxEvaluationsPerMonth",
];

export function buildPlanUsageItems(
  limits: BillingLimits,
  counts: Record<PlanUsageLimitKey, number>,
  keys: PlanUsageLimitKey[] = DASHBOARD_PLAN_USAGE_KEYS,
): PlanUsageLimitItem[] {
  return keys.map((key) => {
    const rawLimit = limits[key];
    const limit = typeof rawLimit === "number" ? rawLimit : -1;
    const current = counts[key] ?? 0;
    const finite = limit !== -1;
    const percentUsed =
      finite && limit > 0 ? Math.min(100, Math.round((current / limit) * 100)) : 0;
    const atLimit = finite && current >= limit;
    const nearLimit = finite && !atLimit && percentUsed >= 80;

    return {
      key,
      label: LIMIT_LABELS[key],
      current,
      limit,
      percentUsed,
      atLimit,
      nearLimit,
    };
  });
}
