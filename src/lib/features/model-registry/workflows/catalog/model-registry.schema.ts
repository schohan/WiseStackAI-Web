import type { ObjectId } from "mongodb";

// ── Collection constants ────────────────────────────────────────────

export const PROVIDERS_COLLECTION = "providers";
/** Staging area for models loaded from external sources (OpenRouter, AA, etc.). */
export const STAGED_MODELS_COLLECTION = "stagedModels";

// ── Provider ────────────────────────────────────────────────────────
export type ProviderStatus = "active" | "inactive";

export type ProviderCrawlStatus =
  | "pending"
  | "queued"
  | "crawling"
  | "review_ready"
  | "approved"
  | "recrawl_requested";

export interface ProviderDocument {
  _id: ObjectId;
  name: string;
  slug: string;
  website?: string | null;
  apiBaseUrl?: string;
  authMethod?: string;
  regions: string[];
  dataProcessingLocations: string[];
  complianceCertifications: string[];
  termsUrl?: string | null;
  sourceKeys?: Record<string, string>;
  aaProviderDetailUrl?: string | null;
  crawlStatus?: ProviderCrawlStatus;
  status: ProviderStatus;
  createdAt: Date;
  updatedAt: Date;
}

// ── Model sub-types ─────────────────────────────────────────────────

export type ModelStatus = "active" | "deprecated" | "preview" | "inactive";

export type DataQuality = "complete" | "partial" | "unverified";

export interface ModelLatency {
  medianTimeToFirstTokenSeconds?: number | null;
  medianOutputTokensPerSecond?: number | null;
  p50?: number | null;
  p95?: number | null;
  p99?: number | null;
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

export interface ModelLeaderboardScores {
  mmlu?: number;
  humanEval?: number;
  [key: string]: number | undefined;
}

export interface ModalityPricing {
  currency: string;
  input1mTokens?: number | null;
  cachedInput1mTokens?: number | null;
  output1mTokens?: number | null;
}

export interface PricingByModality {
  text?: ModalityPricing | null;
  audio?: ModalityPricing | null;
  image?: ModalityPricing | null;
  video?: ModalityPricing | null;
}

export interface ArtificialAnalysisCreator {
  name: string;
  slug: string;
}

export interface ArtificialAnalysisPricing {
  inputPer1m?: number | null;
  outputPer1m?: number | null;
  blendedPer1m?: number | null;
}

export interface ArtificialAnalysisSpeed {
  tokensPerSecond?: number | null;
  timeToFirstTokenMs?: number | null;
  timeToFirstAnswerToken?: number | null;
}

export interface OpenRouterEndpointPricing {
  prompt?: string;
  completion?: string;
  input_cache_read?: string;
  input_cache_write?: string;
  discount?: number;
  [key: string]: unknown;
}

export interface OpenRouterEndpoint {
  providerName: string;
  tag: string;
  contextLength?: number;
  maxCompletionTokens?: number | null;
  pricing: OpenRouterEndpointPricing;
  quantization?: string;
  uptimeLast30m?: number | null;
  supportedParameters?: string[];
  status?: number;
}

export interface OpenRouterReasoningMeta {
  mandatory?: boolean;
  defaultEnabled?: boolean;
  defaultEffort?: string;
  supportedEfforts?: string[];
}

export interface OpenRouterModelMeta {
  description?: string;
  canonicalSlug?: string;
  huggingFaceId?: string;
  knowledgeCutoff?: string;
  expirationDate?: string | null;
  supportedParameters?: string[];
  reasoning?: OpenRouterReasoningMeta | null;
  topProvider?: {
    maxCompletionTokens?: number | null;
    isModerated?: boolean;
    contextLength?: number;
  };
  extendedPricing?: Record<string, unknown>;
  openRouterLeaderboardScores?: ModelLeaderboardScores;
  endpoints?: OpenRouterEndpoint[];
  endpointsFetchedAt?: Date | string | null;
}

export interface ArtificialAnalysisModelMeta {
  modelId: string;
  name?: string | null;
  modelSlug: string;
  releaseDate?: string | null;
  creator?: ArtificialAnalysisCreator | null;
  leaderboardScores?: ModelLeaderboardScores | null;
  pricingSummary?: ArtificialAnalysisPricing | null;
  speed?: ArtificialAnalysisSpeed | null;
  evaluations: Record<string, unknown>;
  pricing: Record<string, unknown>;
  medianOutputTokensPerSecond?: number | null;
  medianTimeToFirstTokenSeconds?: number | null;
  medianTimeToFirstAnswerToken?: number | null;
  promptOptions?: Record<string, unknown> | null;
  endpointKey?: string | null;
  modelCategory?: string | null;
  elo?: number | null;
  rank?: number | null;
  ci95?: string | null;
  appearances?: number | null;
  categories?: Record<string, unknown>[];
  modelDetailRaw?: Record<string, unknown> | null;
  modelDetailSourceUrl?: string | null;
  modelDetailSourceUrls?: string[];
  modelDetailCrawledAt?: Date | string | null;
  reasoning?: boolean | null;
  nonReasoningVariantMayExist?: boolean | null;
  inputModalities?: string[];
  outputModalities?: string[];
  knowledgeCutoff?: string | null;
}

// ── Model document ──────────────────────────────────────────────────

export interface ModelLastRefresh {
  jobId: ObjectId;
  at: Date;
  outcome: "created" | "updated" | "skipped" | "error";
}

/** Which catalog source owns the staged row users will see. */
export type ModelPrimarySource = "openrouter" | "direct";

/** Native id from a direct host, kept when OpenRouter is the canonical row. */
export interface DirectSourceAlias {
  connectionSlug: string;
  nativeId: string;
  fetchedAt: Date;
}

export interface ModelSourceAliases {
  direct?: DirectSourceAlias;
}

export interface ModelDocument {
  _id: ObjectId;
  providerId: ObjectId;
  identifier: string;
  /** Optional slug aligned with inference catalog (suffix after `/` in OpenRouter id). */
  modelSlug?: string;
  displayName: string;
  description?: string;
  capabilities: string[];
  contextWindow: number;
  pricing: ModelPricing;
  pricingByModality?: PricingByModality | null;
  leaderboardScores: ModelLeaderboardScores;
  latency?: ModelLatency;
  deploymentOptions: string[];
  compliance: ModelCompliance;
  modelCategory?: string;
  artificialAnalysis?: ArtificialAnalysisModelMeta | null;
  openRouter?: OpenRouterModelMeta | null;
  status: ModelStatus;
  dataQuality: DataQuality;
  releasedAt?: Date;
  deprecatedAt?: Date;
  /** Latest registry refresh that touched this staged model. */
  lastRefresh?: ModelLastRefresh;
  catalogImport?: { sourceId: ObjectId; sourceName: string; runId: ObjectId };
  /** OpenRouter is canonical once it lists the model. Direct-only until then. */
  primarySource?: ModelPrimarySource;
  /** Direct-host native id for a model whose canonical row came from OpenRouter. */
  sourceAliases?: ModelSourceAliases;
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
  sourceId?: string;
  runId?: string;
  review?: string;
  provider?: string;
  activeProviderIds?: string[];
  capabilities?: string[];
  minContextWindow?: number;
  maxPriceInput?: number;
  maxPriceOutput?: number;
  leaderboardScores?: Record<string, number>;
  compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean };
  status?: ModelStatus;
  search?: string;
  /** Inclusive UTC day (`YYYY-MM-DD`) or ISO timestamp. Compared to staged `updatedAt`. */
  fetchedFrom?: string;
  fetchedTo?: string;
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
  pricingByModality?: PricingByModality | null;
  leaderboardScores: ModelLeaderboardScores;
  latency?: ModelLatency;
  deploymentOptions: string[];
  compliance: ModelCompliance;
  modelCategory?: string;
  artificialAnalysis?: ArtificialAnalysisModelMeta | null;
  status?: ModelStatus;
  dataQuality?: DataQuality;
  releasedAt?: string;
}

export interface UpdateModelInput {
  displayName?: string;
  description?: string;
  capabilities?: string[];
  contextWindow?: number;
  pricing?: ModelPricing;
  pricingByModality?: PricingByModality | null;
  leaderboardScores?: ModelLeaderboardScores;
  latency?: ModelLatency;
  deploymentOptions?: string[];
  compliance?: ModelCompliance;
  modelCategory?: string;
  artificialAnalysis?: ArtificialAnalysisModelMeta | null;
  openRouter?: OpenRouterModelMeta | null;
  status?: ModelStatus;
  dataQuality?: DataQuality;
}

export interface UpdateProviderInput {
  name?: string;
  website?: string | null;
  regions?: string[];
  dataProcessingLocations?: string[];
  complianceCertifications?: string[];
  termsUrl?: string | null;
}

// ── Error classes ───────────────────────────────────────────────────

export class ModelNotFoundError extends Error {
  constructor(id: string) {
    super(`Model "${id}" not found`);
    this.name = "ModelNotFoundError";
  }
}

export class InferenceModelNotPromotedError extends Error {
  constructor(inferenceId: string) {
    super(`Model "${inferenceId}" is not promoted for inference`);
    this.name = "InferenceModelNotPromotedError";
  }
}

export class ProviderNotFoundError extends Error {
  constructor(identifier: string) {
    super(`Provider "${identifier}" not found`);
    this.name = "ProviderNotFoundError";
  }
}
