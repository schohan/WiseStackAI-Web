/**
 * Stack Analyzer – shared types aligned with requirements 1–5.
 * AIStackFilter, PresetDefinition, ExplainableMatch, etc.
 */

// --- Filter schema (Req 1 & 2) ---

export interface ReliabilityFilter {
  min_sla_percent?: number;
  multi_region_required?: boolean;
  enterprise_sla_required?: boolean;
}

export interface SecurityComplianceFilter {
  zero_data_retention_required?: boolean;
  required_certifications?: string[];
}

export interface ArchitectureFilter {
  private_networking_required?: boolean;
  hybrid_deployment_supported?: boolean;
}

export interface ModelCapabilityFilter {
  min_context_window_tokens?: number;
  reasoning_optimized?: boolean;
  tool_calling_supported?: boolean;
  supported_tasks?: string[];
  /** Usage styles: summarization, reasoning, coding, conversation, classification, search_rag */
  usage_styles?: string[];
}

export interface PerformanceFilter {
  max_p95_latency_ms?: number;
  streaming_required?: boolean;
}

export interface CostFilter {
  max_cost_per_million_tokens_usd?: number;
}

export interface LifecycleFilter {
  version_pinning_required?: boolean;
  min_deprecation_notice_days?: number;
  public_roadmap_required?: boolean;
  model_governance_required?: boolean;
}

export interface ObservabilityFilter {
  audit_logs_required?: boolean;
  per_request_tracing_required?: boolean;
  prompt_versioning_required?: boolean;
}

export interface OptimizationPreferences {
  reliability_weight?: number;
  performance_weight?: number;
  cost_weight?: number;
  security_weight?: number;
  model_quality_weight?: number;
}

// NEW FILTERS - Added from requirements

export interface ModalityFilter {
  supported_modalities?: string[]; // ["text", "image", "audio", "video"]
}

export interface SafetyQualityFilter {
  max_hallucination_risk?: number; // 1-5 scale (lower is better)
  min_refusal_accuracy?: number; // 1-5 scale (higher is better)
  grounding_required?: boolean;
}

export interface DeploymentFilter {
  required_deployment_models?: string[]; // ["public_api", "private_vpc", "on_prem", "hybrid"]
}

export interface EcosystemFilter {
  required_sdk_languages?: string[]; // ["python", "javascript", "java", "go", "ruby", "csharp"]
  marketplace_integration_required?: boolean;
  enterprise_support_required?: boolean;
}

export interface CommercialsFilter {
  enterprise_discounts_required?: boolean;
  committed_spend_supported?: boolean;
  private_pricing_required?: boolean;
}

export interface AIStackFilter {
  reliability?: ReliabilityFilter;
  security_compliance?: SecurityComplianceFilter;
  architecture?: ArchitectureFilter;
  model_capability?: ModelCapabilityFilter;
  performance?: PerformanceFilter;
  cost?: CostFilter;
  lifecycle?: LifecycleFilter;
  observability?: ObservabilityFilter;
  optimization_preferences?: OptimizationPreferences;
  // New filters from requirements
  modality?: ModalityFilter;
  safety_quality?: SafetyQualityFilter;
  deployment?: DeploymentFilter;
  ecosystem?: EcosystemFilter;
  commercials?: CommercialsFilter;
}

// --- Preset (Req 4) ---

export interface PresetMetadata {
  preset_id: string;
  name: string;
  description: string;
  target_use_case: string;
  assumptions?: Record<string, string>;
  recommended_for?: string;
}

export interface PresetDefinition {
  metadata: PresetMetadata;
  filter_template: AIStackFilter;
}

// --- Explainability (Req 3) ---

export type DecisionType = "pass" | "fail" | "partial";

export interface RuleEvaluation {
  rule_id: string;
  category: string;
  decision: DecisionType;
  expected?: string;
  actual?: string;
  message: string;
  weight?: number;
}

export interface ProviderEvaluation {
  provider_id: string;
  passed: boolean;
  rule_evaluations: RuleEvaluation[];
}

export interface ModelEvaluation {
  provider_id: string;
  model_id: string;
  passed: boolean;
  rule_evaluations: RuleEvaluation[];
}

export interface ExplainableMatch {
  provider_id: string;
  model_id: string;
  final_score?: number;
  summary: string;
  provider_evaluation: ProviderEvaluation;
  model_evaluation: ModelEvaluation;
  /** Optional catalog-derived fields for table display */
  model_display_name?: string;
  provider_display_name?: string;
  /** Price per million output tokens (USD) */
  price_per_million?: number;
  /** Max context window (tokens) */
  context_window?: number;
  /** p95 latency (ms) */
  latency_ms?: number;
  /** Throughput (tokens/sec), when available */
  speed_tok_per_sec?: number;
}

// --- Catalog (Req 1, 13 – backend/skeleton alignment) ---

export interface ProviderEntry {
  provider_id: string;
  name: string;
  sla_availability: number;
  regions: string[];
  compliance: string[];
}

export interface ModelEntry {
  model_id: string;
  provider_id: string;
  context_window: number;
  modalities: string[];
  max_output_tokens: number;
  supports_tools: boolean;
  pricing_output_per_1m: number;
  provider: ProviderEntry;
}

export interface CatalogResponse {
  providers: ProviderEntry[];
  models: ModelEntry[];
}

// --- Saved Analysis Results ---

export interface SavedAnalysisResult {
  id: string;
  name: string;
  description?: string;
  filter: AIStackFilter;
  results: ExplainableMatch[];
  created_at: string;
  updated_at: string;
}
