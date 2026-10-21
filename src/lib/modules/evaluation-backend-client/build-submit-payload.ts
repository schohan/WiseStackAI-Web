import type { ObjectId } from "mongodb";
import { resolveModelPricing } from "../../features/model-registry/workflows/catalog/model-pricing";
import type { ModelDocument } from "../../features/model-registry/workflows/catalog/model-registry.schema";
import type { EvaluationDocument } from "../../features/evaluations/workflows/runs/evaluation.schema";
import {
  toInferenceCredentialWire,
  type ResolvedInferenceCredentials,
} from "../../features/model-ingestion/workflows/source-management/resolve-credentials";
import { resolveInferenceId } from "../../features/model-registry/workflows/catalog/staged-to-inference";
import type { ProviderDocument } from "../../features/model-registry/workflows/catalog/model-registry.schema";

/** Omit null/invalid values so the execution plane contract accepts the payload. */
export function wireInferenceSettings(
  settings: Record<string, unknown> | null | undefined,
): Record<string, unknown> | undefined {
  if (settings != null && typeof settings === "object" && !Array.isArray(settings)) {
    return settings;
  }
  return undefined;
}

export interface EvalSubmitPayload {
  run_id: string;
  dataset: {
    samples: Array<{
      input: string;
      expected_output: string;
      context?: string[];
      evaluation_criteria?: string[];
    }>;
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
    metadata?: Record<string, unknown>;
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
  }>;
}

export function buildEvalSubmitPayload(input: {
  evaluation: EvaluationDocument;
  organizationId: ObjectId;
  samples: Array<{
    input: string;
    expectedOutput: string;
    context?: string[];
    evaluationCriteria?: string[];
  }>;
  models: ModelDocument[];
  mockScenario?: string;
  credentialsByProviderId?: Map<string, ResolvedInferenceCredentials | null>;
  providersById?: Map<string, ProviderDocument>;
}): EvalSubmitPayload {
  const { evaluation, organizationId, samples, models } = input;
  const primary = models[0];
  if (!primary) {
    throw new Error("Evaluation requires at least one model");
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
  const primaryCredentials = credentialsFor(primary.providerId);
  const inferenceSettings = wireInferenceSettings(evaluation.config.inferenceSettings);
  const runsPerSample = evaluation.config.runsPerSample;
  const runs =
    typeof runsPerSample === "number" && Number.isFinite(runsPerSample)
      ? Math.max(1, Math.floor(runsPerSample))
      : 1;

  return {
    run_id: evaluation._id.toString(),
    dataset: {
      samples: samples.map((s) => ({
        input: s.input,
        expected_output: s.expectedOutput,
        ...(s.context && s.context.length > 0 ? { context: s.context } : {}),
        ...(s.evaluationCriteria && s.evaluationCriteria.length > 0
          ? { evaluation_criteria: s.evaluationCriteria }
          : {}),
      })),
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
      metrics: evaluation.config.metrics,
      metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
    },
    model_ids: evaluation.modelIds.map((id) => id.toString()),
    runs_per_sample: runs,
    models: models.map((m) => {
      const pricing = resolveModelPricing(m.pricing);
      return {
        model_id: m._id.toString(),
        display_name: m.displayName,
        provider_id: m.providerId.toString(),
        pricing: {
          input1kTokens: pricing.input1kTokens,
          output1kTokens: pricing.output1kTokens,
        },
        latency_p50_ms: m.latency?.p50 ?? undefined,
        ...credentialsFor(m.providerId),
        ...inferenceFor(m),
      };
    }),
  };
}
