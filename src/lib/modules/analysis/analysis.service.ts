import { type Db, ObjectId } from "mongodb";
import { ModelRegistryRepository } from "../model-registry/model-registry.repository";
import type {
  ModelDocument,
  ProviderDocument,
} from "../model-registry/model-registry.schema";
import { PresetService } from "../presets/preset.service";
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
    presetId?: string,
  ): Promise<ComparisonResult> {
    let resolvedIds = modelIds;

    if (presetId) {
      const presetService = new PresetService(this.db, this.orgId);
      const matches = await presetService.matchPresetToModels(
        new ObjectId(presetId),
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

    return {
      models: comparisonModels,
      dimensions: {
        performance: this.computePerformance(models),
        cost: this.computeCost(models),
        compliance: this.computeCompliance(models),
        latency: this.computeLatency(models),
      },
    };
  }

  // ── Dimension computations ──────────────────────────────────────

  private computePerformance(models: ModelDocument[]): PerformanceDimension[] {
    const benchmarkKeys = new Set<string>();
    for (const model of models) {
      for (const key of Object.keys(model.benchmarks)) {
        if (model.benchmarks[key] != null) {
          benchmarkKeys.add(key);
        }
      }
    }

    const dimensions: PerformanceDimension[] = [];

    for (const benchmark of benchmarkKeys) {
      const rawValues = models.map((m) => m.benchmarks[benchmark] ?? null);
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

      dimensions.push({ benchmark, scores });
    }

    return dimensions;
  }

  private computeCost(models: ModelDocument[]): CostDimension[] {
    return COST_VOLUME_LEVELS.map((tokensPerDay) => {
      const costs: CostBreakdown[] = models.map((m) => {
        const multiplier = tokensPerDay / 1_000;
        const dailyInput = m.pricing.input1kTokens * multiplier;
        const dailyOutput = m.pricing.output1kTokens * multiplier;
        return {
          modelId: m._id.toString(),
          input: round4(dailyInput),
          output: round4(dailyOutput),
          total: round4(dailyInput + dailyOutput),
        };
      });

      return {
        tokensPerDay,
        label: VOLUME_LABELS[tokensPerDay],
        costs,
      };
    });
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

function latencyP50Ms(model: ModelDocument): number | null {
  if (model.latency?.p50 != null) return model.latency.p50;
  const ttftSeconds = model.latency?.medianTimeToFirstTokenSeconds;
  return ttftSeconds != null ? Math.round(ttftSeconds * 1000) : null;
}
