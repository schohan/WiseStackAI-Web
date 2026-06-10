import type { ObjectId } from "mongodb";
import type { ScenarioForMatch } from "../evaluation-scenarios/scenario-capability-match";
import type { ModelBenchmarks, ModelCompliance } from "./model-registry.schema";

/** Mongo collection for OpenRouter-style inference catalog documents. */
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
  /** Keep only models whose capabilities match this evaluation scenario. */
  scenario?: ScenarioForMatch;
  minContextWindow?: number;
  maxPriceInput?: number;
  maxPriceOutput?: number;
  compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean };
  benchmarks?: Record<string, number>;
  status?: string;
  sort?: string;
  order?: "asc" | "desc";
  limit?: number;
  offset?: number;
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

export interface RegistryInferenceListRow {
  inferenceId: string;
  name: string;
  outputModalities: string[];
  contextTokens: number;
  pricing: { input1kTokens: number; output1kTokens: number; currency: string };
  benchmarks: ModelBenchmarks;
  compliance?: ModelCompliance;
  deploymentOptions?: string[];
  catalogModelId?: string;
  status?: string;
  dataQuality?: string;
  providerLabel: string;
}

export interface RegistryInferenceDetail extends RegistryInferenceListRow {
  inferenceRaw: Record<string, unknown>;
  catalogRaw?: Record<string, unknown>;
}
