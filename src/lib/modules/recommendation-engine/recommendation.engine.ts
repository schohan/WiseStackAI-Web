import type {
  ModelDocument,
  ProviderDocument,
  ModelBenchmarks,
} from "../model-registry/model-registry.schema";
import type { PresetDocument } from "../presets/preset.schema";
import type {
  Recommendation,
  RecommendationEngineResult,
  LatencyEstimates,
} from "./recommendation.schema";

// ── Constants ────────────────────────────────────────────────────────

const DEFAULT_TOKENS_PER_DAY = 100_000;
const DAYS_PER_MONTH = 30;

// ── Public API ───────────────────────────────────────────────────────

export function generateRecommendations(
  preset: PresetDocument,
  models: ModelDocument[],
  providers: Map<string, ProviderDocument>,
): RecommendationEngineResult {
  if (models.length === 0) {
    return {
      recommendations: [],
      metadata: {
        totalModelsConsidered: 0,
        modelsExcluded: 0,
        unsatisfiedConstraints: ["No models were provided for evaluation"],
      },
    };
  }

  const qualifying = filterHardConstraints(models, preset);
  const totalExcluded = models.length - qualifying.length;

  if (qualifying.length === 0) {
    const constraints = describeUnsatisfiedConstraints(models, preset);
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

  const perfPick = selectPerformanceTier(qualifying, preset, providers);
  if (perfPick) recommendations.push(perfPick);

  const budgetPick = selectBudgetTier(qualifying, preset, providers);
  if (budgetPick) recommendations.push(budgetPick);

  const balancedPick = selectBalancedTier(qualifying, preset, providers);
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
  preset: PresetDocument,
): ModelDocument[] {
  return models.filter((model) => {
    const req = preset.requirements;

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

    return true;
  });
}

// ── Tier selectors ───────────────────────────────────────────────────

function selectPerformanceTier(
  models: ModelDocument[],
  preset: PresetDocument,
  providers: Map<string, ProviderDocument>,
): Recommendation | null {
  const scored = models
    .map((m) => ({ model: m, score: aggregateBenchmarkScore(m.benchmarks) }))
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  if (!best || best.score === 0) return null;

  const topBenchmarks = getTopBenchmarks(best.model.benchmarks, 3);
  const rationale =
    `Highest overall performance with an aggregate benchmark score of ${best.score.toFixed(1)}. ` +
    `Top benchmarks: ${topBenchmarks.map((b) => `${b.name} (${b.value})`).join(", ")}.`;

  return buildRecommendation("performance", best.model, providers, preset, rationale);
}

function selectBudgetTier(
  models: ModelDocument[],
  preset: PresetDocument,
  providers: Map<string, ProviderDocument>,
): Recommendation | null {
  let eligible = models;

  if (preset.requirements.minPerformance) {
    eligible = models.filter((m) =>
      meetsMinPerformance(m, preset.requirements.minPerformance!),
    );
  }

  if (eligible.length === 0) eligible = models;

  const sorted = eligible
    .map((m) => ({ model: m, cost: totalCostPer1k(m) }))
    .sort((a, b) => a.cost - b.cost);

  const cheapest = sorted[0];
  if (!cheapest) return null;

  const monthlyCost = projectMonthlyCost(cheapest.model, preset);
  const rationale =
    `Lowest cost option at $${monthlyCost.toFixed(2)}/month projected. ` +
    `Input pricing: $${cheapest.model.pricing.input1kTokens}/1K tokens, ` +
    `output pricing: $${cheapest.model.pricing.output1kTokens}/1K tokens.`;

  return buildRecommendation("budget", cheapest.model, providers, preset, rationale);
}

function selectBalancedTier(
  models: ModelDocument[],
  preset: PresetDocument,
  providers: Map<string, ProviderDocument>,
): Recommendation | null {
  const scored = models
    .map((m) => {
      const perf = aggregateBenchmarkScore(m.benchmarks);
      const cost = totalCostPer1k(m);
      const ratio = cost > 0 ? perf / cost : 0;
      return { model: m, perf, cost, ratio };
    })
    .sort((a, b) => b.ratio - a.ratio);

  const best = scored[0];
  if (!best || best.ratio === 0) return null;

  const monthlyCost = projectMonthlyCost(best.model, preset);
  const rationale =
    `Best performance-per-dollar ratio (${best.ratio.toFixed(1)} score/$). ` +
    `Benchmark score: ${best.perf.toFixed(1)}, projected cost: $${monthlyCost.toFixed(2)}/month. ` +
    `Balances capability with cost efficiency.`;

  return buildRecommendation("balanced", best.model, providers, preset, rationale);
}

// ── Helpers ──────────────────────────────────────────────────────────

function buildRecommendation(
  tier: Recommendation["tier"],
  model: ModelDocument,
  providers: Map<string, ProviderDocument>,
  preset: PresetDocument,
  rationale: string,
): Recommendation {
  const provider = providers.get(model.providerId.toString());

  const performanceScores: Record<string, number> = {};
  for (const [key, value] of Object.entries(model.benchmarks)) {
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

  return {
    tier,
    modelId: model._id.toString(),
    providerId: model.providerId.toString(),
    modelName: model.displayName,
    providerName: provider?.name ?? "Unknown",
    projectedMonthlyCost: round2(projectMonthlyCost(model, preset)),
    performanceScores,
    complianceStatus,
    latencyEstimates,
    rationale,
  };
}

function aggregateBenchmarkScore(benchmarks: ModelBenchmarks): number {
  let sum = 0;
  let count = 0;
  for (const value of Object.values(benchmarks)) {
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

function projectMonthlyCost(
  model: ModelDocument,
  preset: PresetDocument,
): number {
  const dailyTokens =
    preset.requirements.maxBudget?.monthlyUsd != null
      ? DEFAULT_TOKENS_PER_DAY
      : DEFAULT_TOKENS_PER_DAY;

  const multiplier = dailyTokens / 1_000;
  const dailyCost =
    model.pricing.input1kTokens * multiplier +
    model.pricing.output1kTokens * multiplier;

  return dailyCost * DAYS_PER_MONTH;
}

function meetsMinPerformance(
  model: ModelDocument,
  thresholds: Record<string, number | undefined>,
): boolean {
  for (const [key, threshold] of Object.entries(thresholds)) {
    if (threshold == null) continue;
    const score = model.benchmarks[key];
    if (score == null || score < threshold) return false;
  }
  return true;
}

function getTopBenchmarks(
  benchmarks: ModelBenchmarks,
  limit: number,
): { name: string; value: number }[] {
  return Object.entries(benchmarks)
    .filter((entry): entry is [string, number] => entry[1] != null)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, value]) => ({ name, value }));
}

function describeUnsatisfiedConstraints(
  models: ModelDocument[],
  preset: PresetDocument,
): string[] {
  const constraints: string[] = [];
  const req = preset.requirements;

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
