import type { ModelAccess, ModelHost } from "../../../../find/model-access";
import type { DiscoveryTask } from "./discovery-categories";
import type { ObjectId } from "mongodb";
import type { ModelLeaderboardScores, ModelCompliance } from "./model-registry.schema";

/** Mongo collection for inference catalog documents (pricing uses `ModelPricing` per 1K tokens). */
export const INFERENCE_MODELS_COLLECTION = "inferenceModels";

/** When no string id exists, listing uses this prefix + Mongo `_id` hex (see `openRouterIdOf`). */
export const INFERENCE_SYNTHETIC_ID_PREFIX = "__id/";

/** Raw document shape varies; normalize via helpers in inference-registry.service. */
export type InferenceModelDocument = Record<string, unknown> & {
  _id: ObjectId;
};

export interface InferenceRegistryFilters {
  search?: string;
  /** Matches `id` prefix like `openai/gpt-4` — provider slug from providers collection or org prefix. */
  providerPrefix?: string;
  capabilities?: string[];
  discoveryTasks?: DiscoveryTask[];
  minContextWindow?: number;
  maxPriceInput?: number;
  maxPriceOutput?: number;
  compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean };
  multiHostOnly?: boolean;
  minHostingProviders?: number;
  minUptimePercent?: number;
  leaderboardScores?: Record<string, number>;
  status?: string;
  /** The org's model access lists: when set, only models they allow are listed. */
  modelAccess?: ModelAccess;
  sort?: string;
  order?: "asc" | "desc";
  limit?: number;
  offset?: number;
}

/**
 * OpenRouter latest-resolution aliases (`~author/family-latest`) float to whatever
 * model is newest. They are not a provider and not a concrete model.
 */
export function isOpenRouterLatestAlias(id: string): boolean {
  return id.trim().startsWith("~");
}

/**
 * OpenRouter presets (`@preset/name`) are saved routing configs. The `@preset`
 * prefix is not a provider.
 */
export function isOpenRouterPreset(id: string): boolean {
  const trimmed = id.trim();
  if (!trimmed) return false;
  const slash = trimmed.indexOf("/");
  const prefix = (slash === -1 ? trimmed : trimmed.slice(0, slash)).toLowerCase();
  return prefix === "@preset";
}

/** Ids that must not become a catalog provider or a concrete model. */
export function isOpenRouterNonProviderId(id: string): boolean {
  return isOpenRouterLatestAlias(id) || isOpenRouterPreset(id);
}

/** Portion after the first `/`, for matching `artificialAnalysis.modelSlug` (e.g. `kwaivgi/kling-v3.0-pro` → `kling-v3.0-pro`). */
export function openRouterSlugTail(openRouterId: string): string {
  const idx = openRouterId.indexOf("/");
  if (idx === -1) return openRouterId;
  return openRouterId.slice(idx + 1);
}

/** Align inference tails (`claude-opus-4.7`) with catalog slugs (`claude-opus-4-7`). */
export function normalizeRegistrySlug(slug: string): string {
  return slug.trim().toLowerCase().replace(/[._]/g, "-");
}

export interface RegistryPriceRange {
  min: number;
  max: number;
}

export interface RegistryHostingEndpoint {
  providerName: string;
  providerSlug?: string;
  tag: string;
  inputPer1mTokens: number;
  outputPer1mTokens: number;
  uptimeLast30m?: number | null;
  maxCompletionTokens?: number | null;
  quantization?: string;
}

export interface RegistryExtendedPricing {
  inputCacheReadPer1m?: number;
  inputCacheWritePer1m?: number;
  imagePerUnit?: number;
  webSearchPerRequest?: number;
  requestPerUnit?: number;
}

export interface RegistryModelEnrichment {
  description?: string;
  inputModalities?: string[];
  huggingFaceId?: string;
  knowledgeCutoff?: string;
  releasedAt?: string;
  expirationDate?: string;
  supportedParameters?: string[];
  maxCompletionTokens?: number | null;
  isModerated?: boolean;
  hostingEndpoints?: RegistryHostingEndpoint[];
  hostingProviderCount?: number;
  priceRangeInputPer1m?: RegistryPriceRange;
  priceRangeOutputPer1m?: RegistryPriceRange;
  extendedPricing?: RegistryExtendedPricing;
  reasoning?: {
    mandatory?: boolean;
    defaultEnabled?: boolean;
    defaultEffort?: string;
    supportedEfforts?: string[];
  };
  providerRegions?: string[];
  providerComplianceCertifications?: string[];
  complianceHints?: {
    hipaa?: boolean;
    gdpr?: boolean;
    soc2?: boolean;
    dataResidency?: string[];
  };
  medianTimeToFirstTokenSeconds?: number | null;
  medianOutputTokensPerSecond?: number | null;
}

export interface RegistryInferenceListRow {
  inferenceId: string;
  name: string;
  outputModalities: string[];
  readsImages: boolean;
  discoveryCapabilities?: string[];
  contextTokens: number;
  pricing: { input1kTokens: number; output1kTokens: number; currency: string };
  leaderboardScores: ModelLeaderboardScores;
  compliance?: ModelCompliance;
  deploymentOptions?: string[];
  catalogModelId?: string;
  status?: string;
  dataQuality?: string;
  providerLabel: string;
  /** Creator slug (`deepseek` in `deepseek/deepseek-r1`), matched by the org's creator list. */
  creatorSlug: string;
  /** Hosts serving the model, by OpenRouter slug. Undefined when there is no endpoint data. */
  hosts?: ModelHost[];
  hostingProviderCount?: number;
  priceRangeInputPer1m?: RegistryPriceRange;
  priceRangeOutputPer1m?: RegistryPriceRange;
  descriptionSnippet?: string;
}

export interface RegistryInferenceDetail extends RegistryInferenceListRow {
  enrichment: RegistryModelEnrichment;
  inferenceRaw: Record<string, unknown>;
  catalogRaw?: Record<string, unknown>;
}
