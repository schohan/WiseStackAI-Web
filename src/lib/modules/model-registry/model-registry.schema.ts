import type { ObjectId } from "mongodb";

// ── Collection constants ────────────────────────────────────────────

export const PROVIDERS_COLLECTION = "providers";
export const MODELS_COLLECTION = "models";

// ── Provider ────────────────────────────────────────────────────────
export type ProviderStatus = "active" | "inactive";

export interface ProviderDocument {
  _id: ObjectId;
  name: string;
  slug: string;
  apiBaseUrl: string;
  authMethod: string;
  regions: string[];
  dataProcessingLocations: string[];
  complianceCertifications: string[];
  termsUrl: string;
  status: ProviderStatus;
  createdAt: Date;
  updatedAt: Date;
}

// ── Model sub-types ─────────────────────────────────────────────────

export type ModelStatus = "active" | "deprecated" | "preview";

export type DataQuality = "complete" | "partial" | "unverified";

export interface ModelLatency {
  medianTimeToFirstTokenSeconds?: number | null;
  medianOutputTokensPerSecond?: number | null;
}

export interface ModelMeta {
  modelId: string;
  modelSlug: string;
  evaluations: Record<string, number>;
  pricing: Record<string, unknown>;
  medianOutputTokensPerSecond?: number | null;
  medianTimeToFirstTokenSeconds?: number | null;
  medianTimeToFirstAnswerToken?: number | null;
  promptOptions?: Record<string, unknown> | null;
}

export interface ModelPricing {
  input1kTokens: number;
  output1kTokens: number;
  currency: string;
}

export interface ModelCompliance {
  hipaa: boolean;
  gdpr: boolean;
  soc2: boolean;
  dataResidency: string[];
}

export interface ModelBenchmarks {
  mmlu?: number;
  humanEval?: number;
  [key: string]: number | undefined;
}

export interface ModelLatency {
  p50: number;
  p95: number;
  p99: number;
}

// ── Model document ──────────────────────────────────────────────────

export interface ModelDocument {
  _id: ObjectId;
  providerId: ObjectId;
  identifier: string;
  displayName: string;
  capabilities: string[];
  contextWindow: number;
  pricing: ModelPricing;
  benchmarks: ModelBenchmarks;
  latency?: ModelLatency;
  deploymentOptions: string[];
  compliance: ModelCompliance;
  modelMeta?: ModelMeta | null;
  status: ModelStatus;
  dataQuality: DataQuality;
  releasedAt?: Date;
  deprecatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ── Joined view (model + inline provider) ───────────────────────────

export interface ModelWithProvider extends ModelDocument {
  provider: {
    name: string;
    slug: string;
    regions: string[];
    complianceCertifications: string[];
  };
}

// ── Filter / pagination types ───────────────────────────────────────

export interface ModelFilters {
  provider?: string;
  activeProviderIds?: string[];
  capabilities?: string[];
  minContextWindow?: number;
  maxPriceInput?: number;
  maxPriceOutput?: number;
  benchmarks?: Record<string, number>;
  compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean };
  status?: ModelStatus;
  search?: string;
  sort?: string;
  order?: "asc" | "desc";
  limit?: number;
  offset?: number;
}

export interface PaginatedModels {
  models: ModelWithProvider[];
  total: number;
  limit: number;
  offset: number;
}

// ── Input types (admin CRUD) ────────────────────────────────────────

export interface CreateModelInput {
  providerId: string;
  identifier: string;
  displayName: string;
  capabilities: string[];
  contextWindow: number;
  pricing: ModelPricing;
  benchmarks: ModelBenchmarks;
  latency?: ModelLatency;
  deploymentOptions: string[];
  compliance: ModelCompliance;
  status?: ModelStatus;
  dataQuality?: DataQuality;
  releasedAt?: string;
}

export interface UpdateModelInput {
  displayName?: string;
  capabilities?: string[];
  contextWindow?: number;
  pricing?: ModelPricing;
  benchmarks?: ModelBenchmarks;
  latency?: ModelLatency;
  deploymentOptions?: string[];
  compliance?: ModelCompliance;
  status?: ModelStatus;
  dataQuality?: DataQuality;
}

// ── Error classes ───────────────────────────────────────────────────

export class ModelNotFoundError extends Error {
  constructor(id: string) {
    super(`Model "${id}" not found`);
    this.name = "ModelNotFoundError";
  }
}

export class ProviderNotFoundError extends Error {
  constructor(identifier: string) {
    super(`Provider "${identifier}" not found`);
    this.name = "ProviderNotFoundError";
  }
}
