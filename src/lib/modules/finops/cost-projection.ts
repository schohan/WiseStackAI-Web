import {
  COST_METHODOLOGY_VERSION,
  type ModelPriceInput,
  type ObservedTestRunCost,
  type PlatformCreditsCost,
  type ProjectedCost,
  type WorkloadScenario,
  type WorkloadScenarioName,
} from "./cost-projection.schema";

const UNSUPPORTED_EXTRAS = [
  "cached token pricing",
  "batch discounts",
  "tool and modality charges",
];

export function projectCost(
  workload: WorkloadScenario,
  price: ModelPriceInput,
  options?: {
    scenario?: WorkloadScenarioName;
    assumptions?: string[];
  },
): ProjectedCost {
  const requestsPerMonth =
    workload.requestPeriod === "day"
      ? workload.requestsPerPeriod * workload.daysPerMonth
      : workload.requestsPerPeriod;
  const inputTokensPerMonth =
    requestsPerMonth * workload.inputTokensPerRequest;
  const outputTokensPerMonth =
    requestsPerMonth * workload.outputTokensPerRequest;
  const missingPriceData: ProjectedCost["missingPriceData"] = [];

  if (!isUsablePrice(price.inputUsdPer1kTokens)) {
    missingPriceData.push("input_tokens");
  }
  if (!isUsablePrice(price.outputUsdPer1kTokens)) {
    missingPriceData.push("output_tokens");
  }

  const complete = missingPriceData.length === 0;
  const perRequest = complete
    ? (workload.inputTokensPerRequest / 1_000) *
        price.inputUsdPer1kTokens! +
      (workload.outputTokensPerRequest / 1_000) *
        price.outputUsdPer1kTokens!
    : null;
  const monthly = perRequest == null ? null : perRequest * requestsPerMonth;

  return {
    kind: "projected",
    methodologyVersion: COST_METHODOLOGY_VERSION,
    scenario: options?.scenario ?? "base",
    currency: price.currency ?? "USD",
    requestsPerMonth,
    inputTokensPerMonth,
    outputTokensPerMonth,
    projectedCostPerRequestUsd: round6(perRequest),
    projectedMonthlyCostUsd: round6(monthly),
    projectedAnnualCostUsd: round6(monthly == null ? null : monthly * 12),
    missingPriceData,
    unsupportedExtras: [...UNSUPPORTED_EXTRAS],
    assumptions: [...(options?.assumptions ?? [])],
  };
}

export function meetsBudget(
  projection: ProjectedCost,
  budget?: { monthlyUsd?: number; perRequestUsd?: number },
): boolean {
  if (!budget) return true;
  if (
    budget.monthlyUsd != null &&
    (projection.projectedMonthlyCostUsd == null ||
      projection.projectedMonthlyCostUsd > budget.monthlyUsd)
  ) {
    return false;
  }
  if (
    budget.perRequestUsd != null &&
    (projection.projectedCostPerRequestUsd == null ||
      projection.projectedCostPerRequestUsd > budget.perRequestUsd)
  ) {
    return false;
  }
  return true;
}

export function observedTestRunCost(
  costUsd: number,
): ObservedTestRunCost {
  return {
    kind: "observed_test_run",
    currency: "USD",
    observedTestRunCostUsd: round6(costUsd) ?? 0,
  };
}

export function platformCredits(credits: number): PlatformCreditsCost {
  return {
    kind: "platform_credits",
    platformCredits: credits,
  };
}

function isUsablePrice(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function round6(value: number | null): number | null {
  return value == null ? null : Math.round(value * 1_000_000) / 1_000_000;
}
