import type {
  ModelDocument,
  ProviderDocument,
  ModelLeaderboardScores,
} from "../../features/model-registry/workflows/catalog/model-registry.schema";
import { meetsBudget, projectCost } from "../../features/finops/workflows/portfolio/cost-projection";
import type {
  ProjectedCost,
  WorkloadProfileDocument,
} from "../../features/finops/workflows/portfolio/cost-projection.schema";
import type { ProjectDocument } from "../projects/project.schema";
import type {
  Recommendation,
  RecommendationEngineResult,
  LatencyEstimates,
} from "./recommendation.schema";

// ── Constants ────────────────────────────────────────────────────────

// ── Public API ───────────────────────────────────────────────────────

export function generateRecommendations(
  project: ProjectDocument,
  models: ModelDocument[],
  providers: Map<string, ProviderDocument>,
  workloadProfile?: WorkloadProfileDocument | null,
): RecommendationEngineResult {
  if (models.length === 0) {
    return {
      recommendations: [],
      metadata: {
        totalModelsConsidered: 0,
        modelsExcluded: 0,
        unsatisfiedConstraints: ["No models were provided for benchmark"],
      },
    };
  }

  const qualifying = filterHardConstraints(models, project, workloadProfile);
  const totalExcluded = models.length - qualifying.length;

  if (qualifying.length === 0) {
    const constraints = describeUnsatisfiedConstraints(
      models,
      project,
      workloadProfile,
    );
    return {
      recommendations: [],
      metadata: {
        totalModelsConsidered: models.length,
        modelsExcluded: totalExcluded,
        unsatisfiedConstraints: constraints,
      },
    };
  }

  const recommendations: Recommendation[] = [];

  const perfPick = selectPerformanceTier(qualifying, providers, workloadProfile);
  if (perfPick) recommendations.push(perfPick);

  const budgetPick = selectBudgetTier(qualifying, project, providers, workloadProfile);
  if (budgetPick) recommendations.push(budgetPick);

  const balancedPick = selectBalancedTier(qualifying, providers, workloadProfile);
  if (balancedPick) recommendations.push(balancedPick);

  if (qualifying.length === 1 && recommendations.length > 1) {
    const single = recommendations[0];
    return {
      recommendations: [
        {
          ...single,
          tier: single.tier,
          rationale: `${single.rationale} This is the only model meeting all constraints, so it is recommended across all tiers.`,
        },
      ],
      metadata: {
        totalModelsConsidered: models.length,
        modelsExcluded: totalExcluded,
      },
    };
  }

  return {
    recommendations,
    metadata: {
      totalModelsConsidered: models.length,
      modelsExcluded: totalExcluded,
    },
  };
}

// ── Hard constraint filtering ────────────────────────────────────────

function filterHardConstraints(
  models: ModelDocument[],
  project: ProjectDocument,
  workloadProfile?: WorkloadProfileDocument | null,
): ModelDocument[] {
  return models.filter((model) => {
    const req = project.requirements;

    if (req.compliance) {
      if (req.compliance.hipaa && !model.compliance.hipaa) return false;
      if (req.compliance.gdpr && !model.compliance.gdpr) return false;
      if (req.compliance.soc2 && !model.compliance.soc2) return false;
      if (req.compliance.dataResidency?.length) {
        const modelRegions = model.compliance.dataResidency ?? [];
        const hasAll = req.compliance.dataResidency.every((r) =>
          modelRegions.some((mr) => mr.toLowerCase() === r.toLowerCase()),
        );
        if (!hasAll) return false;
      }
    }

    if (req.minContextWindow != null) {
      if (model.contextWindow < req.minContextWindow) return false;
    }
    if (req.maxBudget) {
      if (!workloadProfile) return false;
      if (
        !meetsBudget(
          projectionFor(model, workloadProfile),
          req.maxBudget,
        )
      ) {
        return false;
      }
    }

    return true;
  });
}

// ── Tier selectors ───────────────────────────────────────────────────

function selectPerformanceTier(
  models: ModelDocument[],
  providers: Map<string, ProviderDocument>,
  workloadProfile?: WorkloadProfileDocument | null,
): Recommendation | null {
  const scored = models
    .map((m) => ({ model: m, score: aggregateLeaderboardScoreScore(m.leaderboardScores) }))
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  if (!best || best.score === 0) return null;

  const topLeaderboardScores = getTopLeaderboardScores(best.model.leaderboardScores, 3);
  const rationale =
    `Highest overall performance with an aggregate benchmark score of ${best.score.toFixed(1)}. ` +
    `Top benchmarks: ${topLeaderboardScores.map((b) => `${b.name} (${b.value})`).join(", ")}.`;

  return buildRecommendation("performance", best.model, providers, rationale, workloadProfile);
}

function selectBudgetTier(
  models: ModelDocument[],
  project: ProjectDocument,
  providers: Map<string, ProviderDocument>,
  workloadProfile?: WorkloadProfileDocument | null,
): Recommendation | null {
  let eligible = models;

  if (project.requirements.minPerformance) {
    eligible = models.filter((m) =>
      meetsMinPerformance(m, project.requirements.minPerformance!),
    );
  }

  if (eligible.length === 0) eligible = models;

  const sorted = eligible
    .map((m) => ({
      model: m,
      cost: projectionFor(m, workloadProfile).projectedCostPerRequestUsd ??
        totalCostPer1k(m),
    }))
    .sort((a, b) => a.cost - b.cost);

  const cheapest = sorted[0];
  if (!cheapest) return null;

  const monthlyCost = projectionFor(
    cheapest.model,
    workloadProfile,
  ).projectedMonthlyCostUsd;
  const rationale =
    `Lowest cost option${monthlyCost == null ? "" : ` at $${monthlyCost.toFixed(2)}/month projected`}. ` +
    `Input pricing: $${cheapest.model.pricing.input1kTokens}/1K tokens, ` +
    `output pricing: $${cheapest.model.pricing.output1kTokens}/1K tokens.`;

  return buildRecommendation("budget", cheapest.model, providers, rationale, workloadProfile);
}

function selectBalancedTier(
  models: ModelDocument[],
  providers: Map<string, ProviderDocument>,
  workloadProfile?: WorkloadProfileDocument | null,
): Recommendation | null {
  const scored = models
    .map((m) => {
      const perf = aggregateLeaderboardScoreScore(m.leaderboardScores);
      const cost =
        projectionFor(m, workloadProfile).projectedCostPerRequestUsd ??
        totalCostPer1k(m);
      const ratio = cost > 0 ? perf / cost : 0;
      return { model: m, perf, cost, ratio };
    })
    .sort((a, b) => b.ratio - a.ratio);

  const best = scored[0];
  if (!best || best.ratio === 0) return null;

  const monthlyCost = projectionFor(
    best.model,
    workloadProfile,
  ).projectedMonthlyCostUsd;
  const rationale =
    `Best performance-per-dollar ratio (${best.ratio.toFixed(1)} score/$). ` +
    `Benchmark score: ${best.perf.toFixed(1)}${monthlyCost == null ? "" : `, projected cost: $${monthlyCost.toFixed(2)}/month`}. ` +
    `Balances capability with cost efficiency.`;

  return buildRecommendation("balanced", best.model, providers, rationale, workloadProfile);
}

// ── Helpers ──────────────────────────────────────────────────────────

function buildRecommendation(
  tier: Recommendation["tier"],
  model: ModelDocument,
  providers: Map<string, ProviderDocument>,
  rationale: string,
  workloadProfile?: WorkloadProfileDocument | null,
): Recommendation {
  const provider = providers.get(model.providerId.toString());

  const performanceScores: Record<string, number> = {};
  for (const [key, value] of Object.entries(model.leaderboardScores)) {
    if (value != null) performanceScores[key] = value;
  }

  const complianceStatus: Record<string, boolean> = {
    hipaa: model.compliance.hipaa,
    gdpr: model.compliance.gdpr,
    soc2: model.compliance.soc2,
  };

  const latencyEstimates: LatencyEstimates = {
    p50: latencyP50Ms(model),
    p95: model.latency?.p95 ?? null,
    p99: model.latency?.p99 ?? null,
  };

  const projection = projectionFor(model, workloadProfile);
  const monthly = projection.projectedMonthlyCostUsd ?? undefined;
  return {
    tier,
    modelId: model._id.toString(),
    providerId: model.providerId.toString(),
    modelName: model.displayName,
    providerName: provider?.name ?? "Unknown",
    ...(monthly == null
      ? {}
      : {
          projectedMonthlyCost: round2(monthly),
          projectedMonthlyCostUsd: monthly,
        }),
    ...(projection.projectedCostPerRequestUsd == null
      ? {}
      : { projectedCostPerRequestUsd: projection.projectedCostPerRequestUsd }),
    ...(projection.projectedAnnualCostUsd == null
      ? {}
      : { projectedAnnualCostUsd: projection.projectedAnnualCostUsd }),
    costProjection: projection,
    performanceScores,
    complianceStatus,
    latencyEstimates,
    rationale,
  };
}

function aggregateLeaderboardScoreScore(leaderboardScores: ModelLeaderboardScores): number {
  let sum = 0;
  let count = 0;
  for (const value of Object.values(leaderboardScores)) {
    if (value != null) {
      sum += value;
      count++;
    }
  }
  return count > 0 ? sum : 0;
}

function totalCostPer1k(model: ModelDocument): number {
  return model.pricing.input1kTokens + model.pricing.output1kTokens;
}

function projectionFor(
  model: ModelDocument,
  workloadProfile?: WorkloadProfileDocument | null,
): ProjectedCost {
  const workload = workloadProfile?.scenarios.base ?? {
    requestsPerPeriod: 0,
    requestPeriod: "month" as const,
    inputTokensPerRequest: 0,
    outputTokensPerRequest: 0,
    daysPerMonth: 30,
  };
  const projection = projectCost(
    workload,
    {
      inputUsdPer1kTokens: model.pricing?.input1kTokens,
      outputUsdPer1kTokens: model.pricing?.output1kTokens,
      currency: model.pricing?.currency,
    },
    { assumptions: workloadProfile?.assumptions },
  );
  if (!workloadProfile) {
    projection.projectedCostPerRequestUsd = null;
    projection.projectedMonthlyCostUsd = null;
    projection.projectedAnnualCostUsd = null;
    projection.projectionUnavailableReason = "missing_workload_profile";
    projection.assumptions = [
      "No declared workload profile is available; projection is unavailable.",
    ];
  }
  return projection;
}

function meetsMinPerformance(
  model: ModelDocument,
  thresholds: Record<string, number | undefined>,
): boolean {
  for (const [key, threshold] of Object.entries(thresholds)) {
    if (threshold == null) continue;
    const score = model.leaderboardScores[key];
    if (score == null || score < threshold) return false;
  }
  return true;
}

function getTopLeaderboardScores(
  leaderboardScores: ModelLeaderboardScores,
  limit: number,
): { name: string; value: number }[] {
  return Object.entries(leaderboardScores)
    .filter((entry): entry is [string, number] => entry[1] != null)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, value]) => ({ name, value }));
}

function describeUnsatisfiedConstraints(
  models: ModelDocument[],
  project: ProjectDocument,
  workloadProfile?: WorkloadProfileDocument | null,
): string[] {
  const constraints: string[] = [];
  const req = project.requirements;

  if (req.maxBudget && !workloadProfile) {
    constraints.push(
      "Budget constraints require a declared workload profile",
    );
  }

  if (req.compliance) {
    const failedCompliance = models.filter((m) => {
      if (req.compliance!.hipaa && !m.compliance.hipaa) return true;
      if (req.compliance!.gdpr && !m.compliance.gdpr) return true;
      if (req.compliance!.soc2 && !m.compliance.soc2) return true;
      return false;
    });
    if (failedCompliance.length === models.length) {
      constraints.push("Compliance requirements (HIPAA/GDPR/SOC2)");
    }
  }

  if (req.minContextWindow != null) {
    const failedCtx = models.filter(
      (m) => m.contextWindow < req.minContextWindow!,
    );
    if (failedCtx.length === models.length) {
      constraints.push(
        `Minimum context window (${req.minContextWindow.toLocaleString()} tokens)`,
      );
    }
  }

  if (constraints.length === 0) {
    constraints.push("Combination of multiple constraints");
  }

  return constraints;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function latencyP50Ms(model: ModelDocument): number | null {
  if (model.latency?.p50 != null) return model.latency.p50;
  const ttftSeconds = model.latency?.medianTimeToFirstTokenSeconds;
  return ttftSeconds != null ? Math.round(ttftSeconds * 1000) : null;
}
