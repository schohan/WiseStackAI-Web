import type {
  ModelCompliance,
  ModelDocument,
  ModelPricing,
} from "../model-registry/model-registry.schema";
import {
  capabilitiesFromModalityString,
  modalityToCapabilityLabel,
} from "../model-registry/registry-capabilities";
import type { OpenRouterModel } from "./openrouter-client";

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

export function pricingFromOpenRouterModel(model: OpenRouterModel): ModelPricing {
  const promptPerToken = parsePerTokenPrice(model.pricing?.prompt);
  const completionPerToken = parsePerTokenPrice(model.pricing?.completion);
  return {
    input1kTokens: promptPerToken * 1000,
    output1kTokens: completionPerToken * 1000,
    currency: "USD",
  };
}

export function capabilitiesFromOpenRouterModel(model: OpenRouterModel): string[] {
  const caps = new Set<string>(["Chat"]);
  const arch = model.architecture;

  for (const mod of arch?.input_modalities ?? []) {
    const label = modalityToCapabilityLabel(mod, "input");
    if (label) caps.add(label);
  }

  for (const mod of arch?.output_modalities ?? []) {
    const label = modalityToCapabilityLabel(mod, "output");
    if (label) caps.add(label);
  }

  for (const label of capabilitiesFromModalityString(arch?.modality ?? "")) {
    caps.add(label);
  }

  for (const param of model.supported_parameters ?? []) {
    const low = param.toLowerCase();
    if (low === "tools" || low === "tool_choice") caps.add("Function calling / Tools");
    if (low.includes("reasoning")) caps.add("Reasoning");
  }

  return [...caps];
}

export function splitOpenRouterId(id: string): { providerPrefix: string; modelTail: string } | null {
  const slash = id.indexOf("/");
  if (slash <= 0 || slash >= id.length - 1) return null;
  return {
    providerPrefix: id.slice(0, slash),
    modelTail: id.slice(slash + 1),
  };
}

export function providerNameFromPrefix(prefix: string): string {
  return prefix
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export interface StagedModelUpsertFromOpenRouter {
  identifier: string;
  modelSlug: string;
  displayName: string;
  capabilities: string[];
  contextWindow: number;
  pricing: ModelPricing;
  deploymentOptions: string[];
  compliance: ModelCompliance;
  benchmarks: Record<string, never>;
  artificialAnalysis: {
    modelSlug: string;
    modelId: string;
    name: string;
    inputModalities: string[];
    outputModalities: string[];
    pricing: Record<string, unknown>;
  };
  status: "active";
  dataQuality: "partial";
}

export function buildStagedModelUpsertFromOpenRouter(
  model: OpenRouterModel,
): StagedModelUpsertFromOpenRouter | null {
  const parts = splitOpenRouterId(model.id);
  if (!parts) return null;

  const inputModalities = model.architecture?.input_modalities ?? [];
  const outputModalities = model.architecture?.output_modalities ?? [];

  return {
    identifier: parts.modelTail,
    modelSlug: parts.modelTail,
    displayName: model.name?.trim() || parts.modelTail,
    capabilities: capabilitiesFromOpenRouterModel(model),
    contextWindow: model.context_length ?? 0,
    pricing: pricingFromOpenRouterModel(model),
    deploymentOptions: ["api"],
    compliance: DEFAULT_COMPLIANCE,
    benchmarks: {},
    artificialAnalysis: {
      modelSlug: model.id,
      modelId: model.id,
      name: model.name,
      inputModalities,
      outputModalities,
      pricing: (model.pricing ?? {}) as Record<string, unknown>,
    },
    status: "active",
    dataQuality: "partial",
  };
}

export function shouldSkipModelUpdate(existing: ModelDocument): boolean {
  return existing.status === "deprecated" || existing.dataQuality === "complete";
}
