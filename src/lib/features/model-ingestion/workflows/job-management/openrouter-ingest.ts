import { modelCreatorLabel } from "../../../model-registry/workflows/catalog/model-creator-label";
import type {
  ModelLeaderboardScores,
  ModelCompliance,
  ModelDocument,
  ModelPricing,
  OpenRouterEndpoint,
  OpenRouterModelMeta,
  OpenRouterReasoningMeta,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import {
  capabilitiesFromInputOutputModalities,
  capabilitiesFromModalityString,
} from "../../../model-registry/workflows/catalog/registry-capabilities";
import { isOpenRouterNonProviderId } from "../../../model-registry/workflows/catalog/inference-model.schema";
import type { OpenRouterModel } from "./openrouter-client";
import type { OpenRouterPublicEndpoint } from "./openrouter-endpoints-client";

const DEFAULT_COMPLIANCE: ModelCompliance = {
  hipaa: false,
  gdpr: false,
  soc2: false,
  dataResidency: [],
};

function parsePerTokenPrice(value: string | undefined): number {
  if (!value) return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** A router's -1 stays negative here: the registry's "price varies" value (see `hasKnownPrice`). */
export function pricingFromOpenRouterModel(model: OpenRouterModel): ModelPricing {
  const promptPerToken = parsePerTokenPrice(model.pricing?.prompt);
  const completionPerToken = parsePerTokenPrice(model.pricing?.completion);
  return {
    input1kTokens: promptPerToken * 1000,
    output1kTokens: completionPerToken * 1000,
    currency: "USD",
  };
}

export function leaderboardScoresFromOpenRouterModel(model: OpenRouterModel): ModelLeaderboardScores {
  const out: ModelLeaderboardScores = {};
  const aa = model.benchmarks?.artificial_analysis;
  if (!aa) return out;

  if (typeof aa.intelligence_index === "number") {
    out.artificialAnalysisIntelligenceIndex = aa.intelligence_index;
  }
  if (typeof aa.coding_index === "number") {
    out.artificialAnalysisCodingIndex = aa.coding_index;
  }
  if (typeof aa.agentic_index === "number") {
    out.artificialAnalysisAgenticIndex = aa.agentic_index;
  }
  return out;
}

export function reasoningFromOpenRouterModel(
  model: OpenRouterModel,
): OpenRouterReasoningMeta | null {
  const r = model.reasoning;
  if (!r) return null;
  return {
    mandatory: r.mandatory,
    defaultEnabled: r.default_enabled,
    defaultEffort: r.default_effort,
    supportedEfforts: r.supported_efforts,
  };
}

export function openRouterMetaFromModel(model: OpenRouterModel): OpenRouterModelMeta {
  const inputModalities = model.architecture?.input_modalities ?? [];
  const outputModalities = model.architecture?.output_modalities ?? [];

  return {
    description: model.description?.trim() || undefined,
    canonicalSlug: model.canonical_slug,
    huggingFaceId: model.hugging_face_id ?? undefined,
    knowledgeCutoff: model.knowledge_cutoff ?? undefined,
    expirationDate: model.expiration_date ?? undefined,
    supportedParameters: model.supported_parameters,
    reasoning: reasoningFromOpenRouterModel(model),
    topProvider: model.top_provider
      ? {
          maxCompletionTokens: model.top_provider.max_completion_tokens,
          isModerated: model.top_provider.is_moderated,
          contextLength: model.top_provider.context_length,
        }
      : undefined,
    extendedPricing: (model.pricing ?? {}) as Record<string, unknown>,
    openRouterLeaderboardScores: leaderboardScoresFromOpenRouterModel(model),
    endpoints: undefined,
    endpointsFetchedAt: undefined,
  };
}

export function mapOpenRouterEndpoints(
  endpoints: OpenRouterPublicEndpoint[],
): OpenRouterEndpoint[] {
  return endpoints.map((e) => ({
    providerName: e.provider_name,
    tag: e.tag,
    contextLength: e.context_length,
    maxCompletionTokens: e.max_completion_tokens,
    pricing: (e.pricing ?? {}) as OpenRouterEndpoint["pricing"],
    quantization: e.quantization,
    uptimeLast30m: e.uptime_last_30m,
    supportedParameters: e.supported_parameters,
    status: e.status,
  }));
}

function openRouterHasTextOutput(model: OpenRouterModel): boolean {
  const outputs = (model.architecture?.output_modalities ?? []).map((m) =>
    m.trim().toLowerCase(),
  );
  if (outputs.includes("text")) return true;

  const modality = (model.architecture?.modality ?? "").toLowerCase();
  const arrow = modality.indexOf("->");
  if (arrow < 0) return false;
  return modality
    .slice(arrow + 2)
    .split("+")
    .some((token) => token.trim() === "text");
}

export function capabilitiesFromOpenRouterModel(model: OpenRouterModel): string[] {
  const caps = new Set<string>();
  const arch = model.architecture;

  if (openRouterHasTextOutput(model)) {
    caps.add("Text-to-text");
    caps.add("Chat");
  }

  for (const label of capabilitiesFromInputOutputModalities(
    arch?.input_modalities ?? [],
    arch?.output_modalities ?? [],
  )) {
    caps.add(label);
  }

  for (const label of capabilitiesFromModalityString(arch?.modality ?? "")) {
    caps.add(label);
  }

  for (const param of model.supported_parameters ?? []) {
    const low = param.toLowerCase();
    if (low === "tools" || low === "tool_choice") caps.add("Function calling / Tools");
    if (low.includes("reasoning")) caps.add("Reasoning");
    if (low === "structured_outputs" || low === "response_format") {
      caps.add("Structured outputs");
    }
  }

  return [...caps];
}

export function filterOpenRouterCatalog(
  models: OpenRouterModel[],
  modelCreatorKeys: readonly string[] = [],
): OpenRouterModel[] {
  const creators = new Set(modelCreatorKeys);
  return models.filter(({ id }) => {
    if (isOpenRouterNonProviderId(id)) return false;
    const creator = splitOpenRouterId(id)?.providerPrefix;
    return creators.size === 0 || (creator !== undefined && creators.has(creator));
  });
}

export function splitOpenRouterId(id: string): { providerPrefix: string; modelTail: string } | null {
  const slash = id.indexOf("/");
  if (slash <= 0 || slash >= id.length - 1) return null;
  return {
    providerPrefix: id.slice(0, slash),
    modelTail: id.slice(slash + 1),
  };
}

export const providerNameFromPrefix = modelCreatorLabel;

function releasedAtFromOpenRouterCreated(created?: number): Date | undefined {
  if (created == null || !Number.isFinite(created)) return undefined;
  const d = new Date(created * 1000);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function deprecatedAtFromExpiration(expiration?: string | null): Date | undefined {
  if (!expiration?.trim()) return undefined;
  const d = new Date(expiration);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export interface StagedModelUpsertFromOpenRouter {
  identifier: string;
  modelSlug: string;
  displayName: string;
  description?: string;
  capabilities: string[];
  contextWindow: number;
  pricing: ModelPricing;
  deploymentOptions: string[];
  compliance: ModelCompliance;
  leaderboardScores: ModelLeaderboardScores;
  artificialAnalysis: {
    modelSlug: string;
    modelId: string;
    name: string;
    inputModalities: string[];
    outputModalities: string[];
    pricing: Record<string, unknown>;
    /** OpenRouter publishes no evaluation scores; Artificial Analysis ingestion fills these. */
    evaluations: Record<string, unknown>;
    knowledgeCutoff?: string;
  };
  openRouter: OpenRouterModelMeta;
  releasedAt?: Date;
  deprecatedAt?: Date;
  status: "active";
  dataQuality: "partial";
}

export function buildStagedModelUpsertFromOpenRouter(
  model: OpenRouterModel,
): StagedModelUpsertFromOpenRouter | null {
  if (isOpenRouterNonProviderId(model.id)) return null;
  const parts = splitOpenRouterId(model.id);
  if (!parts) return null;

  const inputModalities = model.architecture?.input_modalities ?? [];
  const outputModalities = model.architecture?.output_modalities ?? [];
  const openRouterMeta = openRouterMetaFromModel(model);
  const leaderboardScores = leaderboardScoresFromOpenRouterModel(model);

  return {
    identifier: parts.modelTail,
    modelSlug: parts.modelTail,
    displayName: model.name?.trim() || parts.modelTail,
    description: model.description?.trim() || undefined,
    capabilities: capabilitiesFromOpenRouterModel(model),
    contextWindow: model.context_length ?? 0,
    pricing: pricingFromOpenRouterModel(model),
    deploymentOptions: ["api"],
    compliance: DEFAULT_COMPLIANCE,
    leaderboardScores,
    artificialAnalysis: {
      modelSlug: model.id,
      modelId: model.id,
      name: model.name,
      inputModalities,
      outputModalities,
      pricing: (model.pricing ?? {}) as Record<string, unknown>,
      evaluations: {},
      knowledgeCutoff: model.knowledge_cutoff ?? undefined,
    },
    openRouter: openRouterMeta,
    releasedAt: releasedAtFromOpenRouterCreated(model.created),
    deprecatedAt: deprecatedAtFromExpiration(model.expiration_date),
    status: "active",
    dataQuality: "partial",
  };
}

export function skipModelUpdateReason(existing: {
  status: string;
  dataQuality: string;
}): string | null {
  if (existing.status === "deprecated") return "Model is deprecated";
  if (existing.dataQuality === "complete") return "Data quality is complete";
  return null;
}

export function shouldSkipModelUpdate(existing: ModelDocument): boolean {
  return skipModelUpdateReason(existing) != null;
}

export function mergeOpenRouterEndpointsIntoPayload(
  payload: StagedModelUpsertFromOpenRouter,
  endpoints: OpenRouterEndpoint[],
): StagedModelUpsertFromOpenRouter {
  return {
    ...payload,
    openRouter: {
      ...payload.openRouter,
      endpoints,
      endpointsFetchedAt: new Date(),
    },
  };
}
