import { hasKnownPrice } from "../../features/model-registry/workflows/catalog/model-pricing";
import { type Db, ObjectId } from "mongodb";
import { ModelRegistryRepository } from "../../features/model-registry/workflows/catalog/model-registry.repository";
import type {
  ModelDocument,
  ProviderDocument,
} from "../../features/model-registry/workflows/catalog/model-registry.schema";
import { ProjectService } from "../projects/project.service";
import { projectCost } from "../../features/finops/workflows/portfolio/cost-projection";
import {
  COST_METHODOLOGY_VERSION,
  type NamedPlanningScenario,
  type WorkloadScenario,
  type WorkloadScenarioName,
} from "../../features/finops/workflows/portfolio/cost-projection.schema";
import { WorkloadProfileService } from "../../features/finops/workflows/portfolio/workload-profile.service";
import {
  COST_VOLUME_LEVELS,
  AnalysisValidationError,
  type ComparisonResult,
  type ComparisonModel,
  type PerformanceDimension,
  type PerformanceScore,
  type CostDimension,
  type CostBreakdown,
  type ComplianceDimension,
  type ComplianceEntry,
  type LatencyDimension,
  type LatencyEntry,
  type CostVolumeLevel,
  type CompareModelsInput,
} from "./analysis.schema";

const MIN_MODELS = 2;
const MAX_MODELS = 10;

const VOLUME_LABELS: Record<CostVolumeLevel, string> = {
  1_000: "1K tokens/day",
  10_000: "10K tokens/day",
  100_000: "100K tokens/day",
  1_000_000: "1M tokens/day",
};

export class AnalysisService {
  private modelRepo: ModelRegistryRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.modelRepo = new ModelRegistryRepository(db);
  }

  async compareModels(
    modelIds: string[],
    projectId?: string,
    planning?: Pick<CompareModelsInput, "workloadProfile" | "inlineScenario">,
  ): Promise<ComparisonResult> {
    let resolvedIds = modelIds;

    if (projectId) {
      const projectService = new ProjectService(this.db, this.orgId);
      const matches = await projectService.matchProjectToModels(
        new ObjectId(projectId),
      );
      const matchedIds = matches.map((m) => m.modelId);
      resolvedIds = [...new Set([...modelIds, ...matchedIds])];
    }

    if (resolvedIds.length < MIN_MODELS) {
      throw new AnalysisValidationError(
        `At least ${MIN_MODELS} models are required for comparison`,
      );
    }
    if (resolvedIds.length > MAX_MODELS) {
      resolvedIds = resolvedIds.slice(0, MAX_MODELS);
    }

    const objectIds = resolvedIds
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));

    if (objectIds.length < MIN_MODELS) {
      throw new AnalysisValidationError(
        `At least ${MIN_MODELS} valid model IDs are required`,
      );
    }

    const models = await this.modelRepo.findModelsByIds(objectIds);
    if (models.length < MIN_MODELS) {
      throw new AnalysisValidationError(
        `Only ${models.length} model(s) found — at least ${MIN_MODELS} are required`,
      );
    }

    const providerIds = [
      ...new Set(models.map((m) => m.providerId.toString())),
    ].map((id) => new ObjectId(id));
    const providers = await this.modelRepo.findProvidersByIds(providerIds);
    const providerMap = new Map<string, ProviderDocument>(
      providers.map((p) => [p._id.toString(), p]),
    );

    const comparisonModels = models.map((m) =>
      this.toComparisonModel(m, providerMap),
    );

    const planningScenario = await this.resolvePlanningScenario(projectId, planning);
    return {
      models: comparisonModels,
      ...(planningScenario ? { planningScenario } : {}),
      dimensions: {
        performance: this.computePerformance(models),
        cost: this.computeCost(models, planningScenario),
        compliance: this.computeCompliance(models),
        latency: this.computeLatency(models),
      },
    };
  }

  // ── Dimension computations ──────────────────────────────────────

  private computePerformance(models: ModelDocument[]): PerformanceDimension[] {
    const leaderboardScoreKeys = new Set<string>();
    for (const model of models) {
      for (const key of Object.keys(model.leaderboardScores)) {
        if (model.leaderboardScores[key] != null) {
          leaderboardScoreKeys.add(key);
        }
      }
    }

    const dimensions: PerformanceDimension[] = [];

    for (const leaderboardScore of leaderboardScoreKeys) {
      const rawValues = models.map((m) => m.leaderboardScores[leaderboardScore] ?? null);
      const validValues = rawValues.filter(
        (v): v is number => v !== null,
      );
      const maxVal = validValues.length > 0 ? Math.max(...validValues) : 1;

      const scores: PerformanceScore[] = models.map((m, i) => {
        const raw = rawValues[i];
        return {
          modelId: m._id.toString(),
          raw,
          normalized: raw !== null && maxVal > 0
            ? Math.round((raw / maxVal) * 100)
            : null,
        };
      });

      dimensions.push({ leaderboardScore, scores });
    }

    return dimensions;
  }

  private computeCost(
    models: ModelDocument[],
    planningScenario?: NamedPlanningScenario,
  ): CostDimension[] {
    if (planningScenario) {
      const projectionDayTokens =
        planningScenario.scenario.requestPeriod === "day"
          ? planningScenario.scenario.requestsPerPeriod *
            (planningScenario.scenario.inputTokensPerRequest +
              planningScenario.scenario.outputTokensPerRequest)
          : 0;
      return [{
        costKind: "projected",
        tokensPerDay: projectionDayTokens as CostVolumeLevel,
        label: planningScenario.name,
        methodologyVersion: COST_METHODOLOGY_VERSION,
        assumptions: planningScenario.scenario
          ? [`Named ${planningScenario.source.replace("_", " ")} scenario.`]
          : [],
        costs: models.map((model) => {
          const requestsPerMonth =
            planningScenario.scenario.requestPeriod === "day"
              ? planningScenario.scenario.requestsPerPeriod *
                planningScenario.scenario.daysPerMonth
              : planningScenario.scenario.requestsPerPeriod;
          const projection = projectCost(
            planningScenario.scenario,
            {
              inputUsdPer1kTokens: model.pricing?.input1kTokens,
              outputUsdPer1kTokens: model.pricing?.output1kTokens,
              currency: model.pricing?.currency,
            },
          );
          const known = hasKnownPrice(model.pricing);
          return {
            modelId: model._id.toString(),
            input: known ? round4(
              (requestsPerMonth *
                planningScenario.scenario.inputTokensPerRequest /
                1_000) *
                model.pricing.input1kTokens,
            ) : null,
            output: known ? round4(
              (requestsPerMonth *
                planningScenario.scenario.outputTokensPerRequest /
                1_000) *
                model.pricing.output1kTokens,
            ) : null,
            total: projection.projectedMonthlyCostUsd,
            projection,
          };
        }),
      }];
    }
    return COST_VOLUME_LEVELS.map((tokensPerDay) => {
      const costs: CostBreakdown[] = models.map((m) => {
        const inputTokens = tokensPerDay / 2;
        const outputTokens = tokensPerDay / 2;
        const projection = projectCost(
          {
            requestsPerPeriod: 1,
            requestPeriod: "day",
            inputTokensPerRequest: inputTokens,
            outputTokensPerRequest: outputTokens,
            daysPerMonth: 1,
          },
          {
            inputUsdPer1kTokens: m.pricing?.input1kTokens,
            outputUsdPer1kTokens: m.pricing?.output1kTokens,
            currency: m.pricing?.currency,
          },
        );
        const known = hasKnownPrice(m.pricing);
        const dailyInput = (inputTokens / 1_000) * m.pricing.input1kTokens;
        const dailyOutput = (outputTokens / 1_000) * m.pricing.output1kTokens;
        return {
          modelId: m._id.toString(),
          input: known ? round4(dailyInput) : null,
          output: known ? round4(dailyOutput) : null,
          total: projection.projectedMonthlyCostUsd == null ? null : round4(projection.projectedMonthlyCostUsd),
        };
      });

      return {
        costKind: "projected" as const,
        tokensPerDay,
        label: VOLUME_LABELS[tokensPerDay],
        methodologyVersion: COST_METHODOLOGY_VERSION,
        assumptions: [
          "Daily token volume is split evenly between input and output tokens.",
          "One projection day is used; unsupported extras are excluded.",
        ],
        costs,
      };
    });
  }

  private async resolvePlanningScenario(
    projectId: string | undefined,
    planning?: Pick<CompareModelsInput, "workloadProfile" | "inlineScenario">,
  ): Promise<NamedPlanningScenario | undefined> {
    if (planning?.inlineScenario) {
      validateWorkloadScenario(planning.inlineScenario.scenario);
      const name = planning.inlineScenario.name.trim();
      if (!name) throw new AnalysisValidationError("inlineScenario.name is required");
      return { name, scenario: planning.inlineScenario.scenario, source: "inline" };
    }
    if (!projectId && !planning?.workloadProfile) return undefined;
    const profile = await new WorkloadProfileService(this.db, this.orgId).getEffective({
      projectId: projectId,
    });
    if (!profile) {
      if (planning?.workloadProfile) {
        throw new AnalysisValidationError("No effective workload profile was found");
      }
      return undefined;
    }
    const key = planning?.workloadProfile?.scenario ?? "base";
    const scenario = profile.scenarios[key as WorkloadScenarioName];
    if (!scenario) {
      throw new AnalysisValidationError(`Workload profile has no ${key} scenario`);
    }
    return {
      name: `${profile.name} — ${key}`,
      scenario,
      source: "workload_profile",
      workloadProfileId: profile._id.toString(),
    };
  }

  private computeCompliance(models: ModelDocument[]): ComplianceDimension {
    const entries: ComplianceEntry[] = models.map((m) => ({
      modelId: m._id.toString(),
      hipaa: m.compliance.hipaa,
      gdpr: m.compliance.gdpr,
      soc2: m.compliance.soc2,
      dataResidency: m.compliance.dataResidency,
    }));

    return { entries };
  }

  private computeLatency(models: ModelDocument[]): LatencyDimension[] {
    const percentiles = ["p50", "p95", "p99"] as const;

    return percentiles.map((percentile) => {
      const entries: LatencyEntry[] = models.map((m) => ({
        modelId: m._id.toString(),
        p50: latencyP50Ms(m),
        p95: m.latency?.p95 ?? null,
        p99: m.latency?.p99 ?? null,
      }));

      return { percentile, entries };
    });
  }

  // ── Helpers ─────────────────────────────────────────────────────

  private toComparisonModel(
    model: ModelDocument,
    providerMap: Map<string, ProviderDocument>,
  ): ComparisonModel {
    const provider = providerMap.get(model.providerId.toString());
    return {
      modelId: model._id.toString(),
      displayName: model.displayName,
      identifier: model.identifier,
      providerName: provider?.name ?? "Unknown",
      providerSlug: provider?.slug ?? "unknown",
      contextWindow: model.contextWindow,
      status: model.status,
      dataQuality: model.dataQuality,
    };
  }
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function validateWorkloadScenario(scenario: WorkloadScenario): void {
  if (!scenario || !["day", "month"].includes(scenario.requestPeriod)) {
    throw new AnalysisValidationError("inlineScenario.requestPeriod must be day or month");
  }
  for (const key of [
    "requestsPerPeriod",
    "inputTokensPerRequest",
    "outputTokensPerRequest",
    "daysPerMonth",
  ] as const) {
    if (!Number.isFinite(scenario[key]) || scenario[key] < 0) {
      throw new AnalysisValidationError(`inlineScenario.${key} must be non-negative`);
    }
  }
  if (scenario.daysPerMonth < 1 || scenario.daysPerMonth > 31) {
    throw new AnalysisValidationError("inlineScenario.daysPerMonth must be between 1 and 31");
  }
}

function latencyP50Ms(model: ModelDocument): number | null {
  if (model.latency?.p50 != null) return model.latency.p50;
  const ttftSeconds = model.latency?.medianTimeToFirstTokenSeconds;
  return ttftSeconds != null ? Math.round(ttftSeconds * 1000) : null;
}
