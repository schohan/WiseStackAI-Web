import type { HostRouting } from "../model-access/model-access";
import type { ObjectId } from "mongodb";
import { resolveModelPricing } from "../../features/model-registry/workflows/catalog/model-pricing";
import type { ModelDocument } from "../../features/model-registry/workflows/catalog/model-registry.schema";
import type {
  BenchmarkDocument,
  BenchmarkPromptSnapshot,
} from "../../features/benchmarks/workflows/runs/benchmark.schema";
import { JUDGE_PROMPT_TEMPLATE_ID, metricUsesJudge } from "../../features/benchmarks/workflows/runs/benchmark.schema";
import type { GoldenDatasetSample } from "../../features/golden-datasets/workflows/datasets/golden-dataset.schema";
import {
  toInferenceCredentialWire,
  type ResolvedInferenceCredentials,
} from "../../features/model-ingestion/workflows/source-management/resolve-credentials";
import { resolveInferenceId } from "../../features/model-registry/workflows/catalog/staged-to-inference";
import type { ProviderDocument } from "../../features/model-registry/workflows/catalog/model-registry.schema";
import { DEFAULT_JOB_MAX_RETRIES } from "../../job-retries";

/** Omit null/invalid values so the execution plane contract accepts the payload. */
export function wireInferenceSettings(
  settings: Record<string, unknown> | null | undefined,
): Record<string, unknown> | undefined {
  if (settings != null && typeof settings === "object" && !Array.isArray(settings)) {
    return settings;
  }
  return undefined;
}

/** Contract fields are optional numbers. Null from stored config must be omitted, not sent. */
function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export interface EvalSubmitPayload {
  run_id: string;
  dataset: {
    samples: GoldenDatasetSample[];
    /** Extraction datasets: fields scored one by one by the execution plane. */
    field_schema?: Array<{ name: string; type: string }>;
    /** Pass/fail criteria every case is judged against by rubric_score. */
    criteria?: string[];
  };
  agent_config: {
    organization_id: string;
    model_id: string;
    provider_id: string;
    inference_settings?: Record<string, unknown>;
    api_base_url?: string;
    api_key?: string;
    adapter?: string;
    inference_id?: string;
    provider_slug?: string;
  };
  eval_config: {
    metrics: string[];
    seed?: number;
    concurrency?: number;
    budget?: { max_cost_usd?: number; max_tokens?: number };
    timeout_seconds?: number;
    max_retries?: number;
    metadata?: Record<string, unknown>;
    judge?: {
      model_id: string;
      provider_id: string;
      inference_id?: string;
      provider_slug?: string;
      api_base_url?: string;
      api_key?: string;
      adapter?: string;
      hosting_only?: string[];
      temperature: number;
      seed?: number;
      prompt_template_id: string;
    };
    /** Pinned project prompt, rendered per case by the execution plane. */
    prompt?: { template_id: string; version: number; body: string };
  };
  model_ids: string[];
  runs_per_sample: number;
  models: Array<{
    model_id: string;
    display_name: string;
    provider_id: string;
    pricing: { input1kTokens: number; output1kTokens: number };
    latency_p50_ms?: number;
    api_base_url?: string;
    api_key?: string;
    adapter?: string;
    inference_id?: string;
    provider_slug?: string;
    /** OpenRouter hosts the org allows; set only for OpenRouter models under a hosting list. */
    hosting_only?: string[];
  }>;
}

export function buildEvalSubmitPayload(input: {
  benchmark: BenchmarkDocument;
  organizationId: ObjectId;
  samples: GoldenDatasetSample[];
  models: ModelDocument[];
  mockScenario?: string;
  credentialsByProviderId?: Map<string, ResolvedInferenceCredentials | null>;
  providersById?: Map<string, ProviderDocument>;
  judgeModel?: ModelDocument | null;
  /** Pinned project prompt for this run. Omitted when nothing is pinned. */
  prompt?: BenchmarkPromptSnapshot | null;
  /** Allowed hosts per catalog model id, from the org's hosting provider list. */
  hostRouting?: Map<string, HostRouting>;
  /** Dataset fields for field_accuracy and line_item_f1. */
  fieldSchema?: Array<{ name: string; type: string }>;
  /** Dataset criteria for rubric_score. */
  criteria?: string[];
}): EvalSubmitPayload {
  const { benchmark, organizationId, samples, models } = input;
  const config = benchmark.config;
  if (!config) {
    throw new Error("Benchmark run config is required");
  }
  const primary = models[0];
  if (!primary) {
    throw new Error("Benchmark requires at least one model");
  }

  const metadata: Record<string, unknown> = {};
  if (input.mockScenario) {
    metadata.mock_scenario = input.mockScenario;
  }

  const credentialsFor = (providerId: { toString(): string }) =>
    toInferenceCredentialWire(
      input.credentialsByProviderId?.get(providerId.toString()) ?? null,
    );
  const inferenceFor = (model: ModelDocument) => {
    const provider = input.providersById?.get(model.providerId.toString());
    const tail =
      model.artificialAnalysis?.modelSlug?.trim() ||
      model.modelSlug?.trim() ||
      model.identifier?.trim();
    if (!provider || !tail) return {};
    return {
      inference_id: resolveInferenceId(model, provider),
      provider_slug: provider.slug,
    };
  };
  /** Host pinning applies only to OpenRouter; a direct adapter (BYOK) has one host. */
  const hostingFor = (model: ModelDocument) => {
    const routing = input.hostRouting?.get(model._id.toString());
    if (!routing || (credentialsFor(model.providerId).adapter ?? "openrouter") !== "openrouter") return {};
    return { hosting_only: routing.hosts };
  };
  const pricingFor = (model: ModelDocument) => {
    const priced = input.hostRouting?.get(model._id.toString())?.priced;
    if (priced) return { input1kTokens: priced.inputPer1m / 1000, output1kTokens: priced.outputPer1m / 1000 };
    const pricing = resolveModelPricing(model.pricing);
    return { input1kTokens: pricing.input1kTokens, output1kTokens: pricing.output1kTokens };
  };
  const primaryCredentials = credentialsFor(primary.providerId);
  const temperature = optionalNumber(config.temperature);
  const seed = optionalNumber(config.seed);
  const concurrency = optionalNumber(config.concurrency);
  const timeoutSeconds = optionalNumber(config.timeoutSeconds);
  const maxRetries = optionalNumber(config.maxRetries) ?? DEFAULT_JOB_MAX_RETRIES;
  const mergedInferenceSettings = {
    ...(config.inferenceSettings ?? {}),
    ...(config.parameters ?? {}),
    ...(temperature !== undefined ? { temperature } : {}),
    ...(seed !== undefined ? { seed } : {}),
  };
  const inferenceSettings =
    Object.keys(mergedInferenceSettings).length > 0
      ? wireInferenceSettings(mergedInferenceSettings)
      : undefined;
  const runsPerSample = config.runsPerSample;
  const runs =
    typeof runsPerSample === "number" && Number.isFinite(runsPerSample)
      ? Math.max(1, Math.floor(runsPerSample))
      : 1;
  const maxCostUsd = optionalNumber(config.budget?.maxCostUsd);
  const maxTokens = optionalNumber(config.budget?.maxTokens);
  const budget =
    maxCostUsd !== undefined || maxTokens !== undefined
      ? {
          ...(maxCostUsd !== undefined ? { max_cost_usd: maxCostUsd } : {}),
          ...(maxTokens !== undefined ? { max_tokens: maxTokens } : {}),
        }
      : undefined;

  return {
    run_id: benchmark._id.toString(),
    dataset: {
      samples,
      ...(input.fieldSchema?.length ? { field_schema: input.fieldSchema.map(({ name, type }) => ({ name, type })) } : {}),
      ...(input.criteria?.length ? { criteria: input.criteria } : {}),
    },
    agent_config: {
      organization_id: organizationId.toString(),
      model_id: primary._id.toString(),
      provider_id: primary.providerId.toString(),
      ...(inferenceSettings ? { inference_settings: inferenceSettings } : {}),
      ...primaryCredentials,
      ...inferenceFor(primary),
    },
    eval_config: {
      metrics: config.metrics,
      ...(seed !== undefined ? { seed } : {}),
      ...(concurrency !== undefined ? { concurrency } : {}),
      ...(budget ? { budget } : {}),
      ...(timeoutSeconds !== undefined ? { timeout_seconds: timeoutSeconds } : {}),
      max_retries: maxRetries,
      ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
      ...(input.judgeModel && config.metrics.some(metricUsesJudge)
        ? {
            judge: {
              model_id: input.judgeModel._id.toString(),
              provider_id: input.judgeModel.providerId.toString(),
              ...credentialsFor(input.judgeModel.providerId),
              ...inferenceFor(input.judgeModel),
              ...hostingFor(input.judgeModel),
              temperature: config.judge?.temperature ?? 0,
              ...(typeof config.judge?.seed === "number" ? { seed: config.judge.seed } : {}),
              prompt_template_id: config.judge?.promptTemplateId ?? JUDGE_PROMPT_TEMPLATE_ID,
            },
          }
        : {}),
      ...(input.prompt
        ? {
            prompt: {
              template_id: input.prompt.templateId,
              version: input.prompt.version,
              body: input.prompt.body,
            },
          }
        : {}),
    },
    model_ids: benchmark.modelIds.map((id) => id.toString()),
    runs_per_sample: runs,
    models: models.map((m) => ({
      model_id: m._id.toString(),
      display_name: m.displayName,
      provider_id: m.providerId.toString(),
      pricing: pricingFor(m),
      latency_p50_ms: m.latency?.p50 ?? undefined,
      ...credentialsFor(m.providerId),
      ...inferenceFor(m),
      ...hostingFor(m),
    })),
  };
}
