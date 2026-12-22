/**
 * What the worker runs for a benchmark, built from stored documents when the job starts.
 * It names each model by catalog inference id and provider slug; keys are resolved per call
 * by the model client, so none is ever stored with the queued job.
 */
import { benchmarkLogIds } from "./benchmark-trace";
import { resolveModelPricing } from "../../../model-registry/workflows/catalog/model-pricing";
import type { ModelDocument, ProviderDocument } from "../../../model-registry/workflows/catalog/model-registry.schema";
import { resolveInferenceId } from "../../../model-registry/workflows/catalog/staged-to-inference";
import type { GoldenDatasetSample } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import type { HostRouting } from "../../../../modules/model-access/model-access";
import { DEFAULT_JOB_MAX_RETRIES } from "../../../../job-retries";
import type { BenchmarkRunInput } from "../runtime/benchmark-runtime";
import type { BenchmarkModel } from "../runtime/model-client";
import type { BenchmarkDocument, BenchmarkPromptSnapshot } from "./benchmark.schema";
import { JUDGE_PROMPT_TEMPLATE_ID, metricUsesJudge } from "./benchmark.schema";

function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export interface RunInputSources {
  benchmark: BenchmarkDocument;
  samples: GoldenDatasetSample[];
  /** Metrics the dataset can score, already narrowed from the benchmark's. */
  metrics: string[];
  models: ModelDocument[];
  providersById: Map<string, ProviderDocument>;
  /** The adapter each catalog provider is reached through (`openrouter`, `anthropic`, ...). */
  adapterByProviderId: Map<string, string | undefined>;
  judgeModel?: ModelDocument | null;
  prompt?: BenchmarkPromptSnapshot | null;
  /** Allowed hosts per catalog model id, from the org's hosting provider list. */
  hostRouting?: Map<string, HostRouting>;
  fieldSchema?: Array<{ name: string; type: string }>;
  criteria?: string[];
}

export function benchmarkRunInput(sources: RunInputSources): BenchmarkRunInput {
  const { benchmark, models } = sources;
  const config = benchmark.config;
  if (!config) throw new Error("Benchmark run config is required");
  if (models.length === 0) throw new Error("Benchmark requires at least one model");

  const asModel = (model: ModelDocument): BenchmarkModel => {
    const provider = sources.providersById.get(model.providerId.toString());
    const tail = model.artificialAnalysis?.modelSlug?.trim() || model.modelSlug?.trim() || model.identifier?.trim();
    const routing = sources.hostRouting?.get(model._id.toString());
    // Host pinning applies only to OpenRouter; a direct adapter (BYOK) has one host.
    const viaOpenRouter = (sources.adapterByProviderId.get(model.providerId.toString()) ?? "openrouter") === "openrouter";
    const pricing = routing?.priced
      ? { input1kTokens: routing.priced.inputPer1m / 1000, output1kTokens: routing.priced.outputPer1m / 1000 }
      : (({ input1kTokens, output1kTokens }) => ({ input1kTokens, output1kTokens }))(resolveModelPricing(model.pricing));
    const latency = optionalNumber(model.latency?.p50);
    return {
      modelId: model._id.toString(),
      displayName: model.displayName,
      ...(provider && tail ? { inferenceId: resolveInferenceId(model, provider), providerSlug: provider.slug } : {}),
      ...(routing && viaOpenRouter ? { hostingOnly: routing.hosts } : {}),
      pricing,
      ...(latency !== undefined ? { latencyP50Ms: latency } : {}),
    };
  };

  // Candidates in the benchmark's order; a model missing from the registry is left out.
  const byId = new Map(models.map((model) => [model._id.toString(), model]));
  const candidates = benchmark.modelIds.flatMap((id) => {
    const model = byId.get(id.toString());
    return model ? [asModel(model)] : [];
  });

  const temperature = optionalNumber(config.temperature);
  const seed = optionalNumber(config.seed);
  const timeoutSeconds = optionalNumber(config.timeoutSeconds);
  const inferenceSettings = {
    ...(config.inferenceSettings ?? {}),
    ...(config.parameters ?? {}),
    ...(temperature !== undefined ? { temperature } : {}),
    ...(seed !== undefined ? { seed } : {}),
    ...(timeoutSeconds !== undefined ? { timeout_seconds: timeoutSeconds } : {}),
  };
  const maxCostUsd = optionalNumber(config.budget?.maxCostUsd);
  const maxTokens = optionalNumber(config.budget?.maxTokens);
  const concurrency = optionalNumber(config.concurrency);
  const maxRetries = optionalNumber(config.maxRetries) ?? DEFAULT_JOB_MAX_RETRIES;
  const runs = optionalNumber(config.runsPerSample);

  return {
    runId: benchmark._id.toString(),
    logIds: benchmarkLogIds(benchmark),
    samples: sources.samples,
    ...(sources.fieldSchema?.length ? { fieldSchema: sources.fieldSchema.map(({ name, type }) => ({ name, type })) } : {}),
    ...(sources.criteria?.length ? { criteria: sources.criteria } : {}),
    metrics: sources.metrics,
    runsPerSample: runs !== undefined ? Math.max(1, Math.floor(runs)) : 1,
    models: candidates,
    ...(sources.judgeModel && sources.metrics.some(metricUsesJudge)
      ? {
          judge: {
            model: asModel(sources.judgeModel),
            temperature: config.judge?.temperature ?? 0,
            promptTemplateId: config.judge?.promptTemplateId ?? JUDGE_PROMPT_TEMPLATE_ID,
          },
        }
      : {}),
    ...(sources.prompt
      ? { prompt: { templateId: sources.prompt.templateId, version: sources.prompt.version, body: sources.prompt.body } }
      : {}),
    ...(concurrency !== undefined ? { concurrency } : {}),
    maxAttempts: Math.max(1, Math.floor(maxRetries) + 1),
    ...(maxCostUsd !== undefined || maxTokens !== undefined
      ? { budget: { ...(maxCostUsd !== undefined ? { maxCostUsd } : {}), ...(maxTokens !== undefined ? { maxTokens } : {}) } }
      : {}),
    ...(Object.keys(inferenceSettings).length > 0 ? { inferenceSettings } : {}),
  };
}
