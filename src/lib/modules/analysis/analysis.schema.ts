// ── Volume levels for cost projections ───────────────────────────────

export const COST_VOLUME_LEVELS = [1_000, 10_000, 100_000, 1_000_000] as const;
export type CostVolumeLevel = (typeof COST_VOLUME_LEVELS)[number];

// ── Comparison model (summary per model) ─────────────────────────────

export interface ComparisonModel {
  modelId: string;
  displayName: string;
  identifier: string;
  providerName: string;
  providerSlug: string;
  contextWindow: number;
  status: "active" | "deprecated" | "preview" | "inactive";
  dataQuality: "complete" | "partial" | "unverified";
}

// ── Performance dimension ────────────────────────────────────────────

export interface PerformanceScore {
  modelId: string;
  raw: number | null;
  normalized: number | null;
}

export interface PerformanceDimension {
  benchmark: string;
  scores: PerformanceScore[];
}

// ── Cost dimension ───────────────────────────────────────────────────

export interface CostBreakdown {
  modelId: string;
  input: number;
  output: number;
  total: number;
}

export interface CostDimension {
  tokensPerDay: CostVolumeLevel;
  label: string;
  costs: CostBreakdown[];
}

// ── Compliance dimension ─────────────────────────────────────────────

export interface ComplianceEntry {
  modelId: string;
  hipaa: boolean;
  gdpr: boolean;
  soc2: boolean;
  dataResidency: string[];
}

export interface ComplianceDimension {
  entries: ComplianceEntry[];
}

// ── Latency dimension ────────────────────────────────────────────────

export interface LatencyEntry {
  modelId: string;
  p50: number | null;
  p95: number | null;
  p99: number | null;
}

export interface LatencyDimension {
  percentile: "p50" | "p95" | "p99";
  entries: LatencyEntry[];
}

// ── Full comparison result ───────────────────────────────────────────

export interface ComparisonResult {
  models: ComparisonModel[];
  dimensions: {
    performance: PerformanceDimension[];
    cost: CostDimension[];
    compliance: ComplianceDimension;
    latency: LatencyDimension[];
  };
}

// ── Input type ───────────────────────────────────────────────────────

export interface CompareModelsInput {
  modelIds: string[];
  presetId?: string;
}

// ── Error classes ────────────────────────────────────────────────────

export class AnalysisValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnalysisValidationError";
  }
}
