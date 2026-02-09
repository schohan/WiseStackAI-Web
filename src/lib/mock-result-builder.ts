/**
 * MockResultBuilder – builds ExplainableMatch[] from input filters and a catalog.
 * Aligned with Req 3 (explainability-ui-mapping): evaluation traces, human-readable summary,
 * UI-ready ExplainableMatch shape.
 */

import type {
  AIStackFilter,
  ExplainableMatch,
  RuleEvaluation,
  ProviderEvaluation,
  ModelEvaluation,
  OptimizationPreferences,
} from "./stack-analyzer-types.js";

const DECISION_PASS: RuleEvaluation["decision"] = "pass";
const DECISION_FAIL: RuleEvaluation["decision"] = "fail";
const DECISION_PARTIAL: RuleEvaluation["decision"] = "partial";

/** Internal catalog entry shape used by the builder (provider + models). */
export interface MockProviderEntry {
  provider_id: string;
  provider_name: string;
  published_sla_percent: number;
  multi_region_supported: boolean;
  zero_data_retention_available: boolean;
  certifications: string[];
  private_networking_supported: boolean;
  hybrid_supported: boolean;
  audit_logs_available: boolean;
  per_request_metrics: boolean;
  models: MockModelEntry[];
}

export interface MockModelEntry {
  model_id: string;
  name: string;
  max_context_tokens: number;
  reasoning_optimized: boolean;
  tool_calling_supported: boolean;
  streaming_supported: boolean;
  tasks_supported: string[];
  p95_latency_ms: number;
  output_cost_per_million_tokens_usd: number;
  deprecated: boolean;
}

const DEFAULT_CATALOG: MockProviderEntry[] = [
  {
    provider_id: "openai",
    provider_name: "OpenAI",
    published_sla_percent: 99.95,
    multi_region_supported: true,
    zero_data_retention_available: true,
    certifications: ["SOC2", "ISO27001"],
    private_networking_supported: true,
    hybrid_supported: false,
    audit_logs_available: true,
    per_request_metrics: true,
    models: [
      {
        model_id: "gpt-4.1",
        name: "GPT-4.1",
        max_context_tokens: 128000,
        reasoning_optimized: true,
        tool_calling_supported: true,
        streaming_supported: true,
        tasks_supported: ["chat", "code", "rag", "agents"],
        p95_latency_ms: 900,
        output_cost_per_million_tokens_usd: 30,
        deprecated: false,
      },
      {
        model_id: "gpt-4.1-mini",
        name: "GPT-4.1 Mini",
        max_context_tokens: 128000,
        reasoning_optimized: true,
        tool_calling_supported: true,
        streaming_supported: true,
        tasks_supported: ["chat", "code", "rag", "agents"],
        p95_latency_ms: 400,
        output_cost_per_million_tokens_usd: 8,
        deprecated: false,
      },
      {
        model_id: "gpt-4o",
        name: "GPT-4o",
        max_context_tokens: 128000,
        reasoning_optimized: true,
        tool_calling_supported: true,
        streaming_supported: true,
        tasks_supported: ["chat", "code", "rag", "agents"],
        p95_latency_ms: 600,
        output_cost_per_million_tokens_usd: 15,
        deprecated: false,
      },
    ],
  },
  {
    provider_id: "anthropic",
    provider_name: "Anthropic",
    published_sla_percent: 99.9,
    multi_region_supported: true,
    zero_data_retention_available: true,
    certifications: ["SOC2"],
    private_networking_supported: true,
    hybrid_supported: false,
    audit_logs_available: true,
    per_request_metrics: true,
    models: [
      {
        model_id: "claude-3-opus",
        name: "Claude 3 Opus",
        max_context_tokens: 200000,
        reasoning_optimized: true,
        tool_calling_supported: true,
        streaming_supported: true,
        tasks_supported: ["chat", "code", "rag", "agents"],
        p95_latency_ms: 1200,
        output_cost_per_million_tokens_usd: 75,
        deprecated: false,
      },
      {
        model_id: "claude-3.5-sonnet",
        name: "Claude 3.5 Sonnet",
        max_context_tokens: 200000,
        reasoning_optimized: true,
        tool_calling_supported: true,
        streaming_supported: true,
        tasks_supported: ["chat", "code", "rag", "agents"],
        p95_latency_ms: 800,
        output_cost_per_million_tokens_usd: 15,
        deprecated: false,
      },
      {
        model_id: "claude-3-haiku",
        name: "Claude 3 Haiku",
        max_context_tokens: 200000,
        reasoning_optimized: false,
        tool_calling_supported: true,
        streaming_supported: true,
        tasks_supported: ["chat", "code", "rag"],
        p95_latency_ms: 300,
        output_cost_per_million_tokens_usd: 1.25,
        deprecated: false,
      },
    ],
  },
  {
    provider_id: "google",
    provider_name: "Google Cloud (Vertex AI)",
    published_sla_percent: 99.9,
    multi_region_supported: true,
    zero_data_retention_available: true,
    certifications: ["SOC2", "ISO27001", "HIPAA"],
    private_networking_supported: true,
    hybrid_supported: true,
    audit_logs_available: true,
    per_request_metrics: true,
    models: [
      {
        model_id: "gemini-2.0-pro",
        name: "Gemini 2.0 Pro",
        max_context_tokens: 1000000,
        reasoning_optimized: true,
        tool_calling_supported: true,
        streaming_supported: true,
        tasks_supported: ["chat", "code", "rag", "agents"],
        p95_latency_ms: 700,
        output_cost_per_million_tokens_usd: 10,
        deprecated: false,
      },
      {
        model_id: "gemini-2.0-flash",
        name: "Gemini 2.0 Flash",
        max_context_tokens: 1000000,
        reasoning_optimized: false,
        tool_calling_supported: true,
        streaming_supported: true,
        tasks_supported: ["chat", "code", "rag"],
        p95_latency_ms: 200,
        output_cost_per_million_tokens_usd: 0.4,
        deprecated: false,
      },
    ],
  },
];

/**
 * Builds mock ExplainableMatch results from filters and an optional catalog.
 * Per Req 3: provider/model evaluation with trace, human-readable summary, deterministic scoring.
 */
export class MockResultBuilder {
  readonly filters: AIStackFilter;
  readonly catalog: MockProviderEntry[];

  constructor(filters: AIStackFilter, catalog: MockProviderEntry[] = DEFAULT_CATALOG) {
    this.filters = filters ?? {};
    this.catalog = catalog;
  }

  /**
   * Provider-level evaluation with trace (Req 3.1).
   */
  evaluateProviderWithTrace(provider: MockProviderEntry): ProviderEvaluation {
    const rule_evaluations: RuleEvaluation[] = [];
    let passed = true;

    const r = this.filters.reliability;
    if (r?.min_sla_percent != null) {
      const ok = provider.published_sla_percent >= r.min_sla_percent;
      if (!ok) passed = false;
      rule_evaluations.push({
        rule_id: "sla_check",
        category: "reliability",
        decision: ok ? DECISION_PASS : DECISION_FAIL,
        expected: `>= ${r.min_sla_percent}%`,
        actual: `${provider.published_sla_percent}%`,
        message: ok ? "Provider meets SLA requirement" : "Provider SLA below requirement",
      });
    }
    if (r?.multi_region_required) {
      const ok = provider.multi_region_supported;
      if (!ok) passed = false;
      rule_evaluations.push({
        rule_id: "multi_region",
        category: "reliability",
        decision: ok ? DECISION_PASS : DECISION_FAIL,
        expected: "multi-region supported",
        actual: ok ? "yes" : "no",
        message: ok ? "Multi-region supported" : "Multi-region not supported",
      });
    }

    const s = this.filters.security_compliance;
    if (s?.zero_data_retention_required) {
      const ok = provider.zero_data_retention_available;
      if (!ok) passed = false;
      rule_evaluations.push({
        rule_id: "zero_retention",
        category: "security_compliance",
        decision: ok ? DECISION_PASS : DECISION_FAIL,
        expected: "zero data retention available",
        actual: ok ? "yes" : "no",
        message: ok ? "Zero data retention available" : "Zero data retention not available",
      });
    }
    if (s?.required_certifications?.length) {
      const missing = s.required_certifications.filter((c) => !provider.certifications.includes(c));
      const ok = missing.length === 0;
      if (!ok) passed = false;
      rule_evaluations.push({
        rule_id: "certifications",
        category: "security_compliance",
        decision: ok ? DECISION_PASS : DECISION_FAIL,
        expected: s.required_certifications.join(", "),
        actual: provider.certifications.join(", "),
        message: ok ? "Required certifications met" : `Missing certifications: ${missing.join(", ")}`,
      });
    }

    const a = this.filters.architecture;
    if (a?.private_networking_required) {
      const ok = provider.private_networking_supported;
      if (!ok) passed = false;
      rule_evaluations.push({
        rule_id: "private_networking",
        category: "architecture",
        decision: ok ? DECISION_PASS : DECISION_FAIL,
        expected: "private networking supported",
        actual: ok ? "yes" : "no",
        message: ok ? "Private networking supported" : "Private networking not supported",
      });
    }

    return {
      provider_id: provider.provider_id,
      passed,
      rule_evaluations,
    };
  }

  /**
   * Model-level evaluation with trace (Req 3.2).
   */
  evaluateModelWithTrace(providerId: string, model: MockModelEntry): ModelEvaluation {
    const rule_evaluations: RuleEvaluation[] = [];
    let passed = true;

    const m = this.filters.model_capability;
    if (m?.min_context_window_tokens != null) {
      const ok = model.max_context_tokens >= m.min_context_window_tokens;
      if (!ok) passed = false;
      rule_evaluations.push({
        rule_id: "context_window",
        category: "model_capability",
        decision: ok ? DECISION_PASS : DECISION_FAIL,
        expected: `>= ${m.min_context_window_tokens}`,
        actual: String(model.max_context_tokens),
        message: ok ? "Context window meets requirement" : "Context window too small",
      });
    }
    if (m?.reasoning_optimized) {
      const ok = model.reasoning_optimized;
      if (!ok) passed = false;
      rule_evaluations.push({
        rule_id: "reasoning",
        category: "model_capability",
        decision: ok ? DECISION_PASS : DECISION_FAIL,
        expected: "reasoning optimized",
        actual: ok ? "yes" : "no",
        message: ok ? "Reasoning optimized" : "Not reasoning optimized",
      });
    }
    if (this.filters.performance?.streaming_required) {
      const ok = model.streaming_supported;
      if (!ok) passed = false;
      rule_evaluations.push({
        rule_id: "streaming",
        category: "performance",
        decision: ok ? DECISION_PASS : DECISION_FAIL,
        expected: "streaming supported",
        actual: ok ? "yes" : "no",
        message: ok ? "Streaming supported" : "Streaming not supported",
      });
    }
    const cost = this.filters.cost?.max_cost_per_million_tokens_usd;
    if (cost != null && model.output_cost_per_million_tokens_usd != null) {
      const ok = model.output_cost_per_million_tokens_usd <= cost;
      if (!ok) passed = false;
      rule_evaluations.push({
        rule_id: "cost",
        category: "cost",
        decision: ok ? DECISION_PASS : DECISION_FAIL,
        expected: `<= $${cost}/M tokens`,
        actual: `$${model.output_cost_per_million_tokens_usd}/M`,
        message: ok ? "Cost within limit" : "Cost exceeds limit",
      });
    }
    const lat = this.filters.performance?.max_p95_latency_ms;
    if (lat != null && model.p95_latency_ms != null) {
      const ok = model.p95_latency_ms <= lat;
      if (!ok) passed = false;
      rule_evaluations.push({
        rule_id: "latency",
        category: "performance",
        decision: ok ? DECISION_PASS : DECISION_FAIL,
        expected: `p95 <= ${lat} ms`,
        actual: `${model.p95_latency_ms} ms`,
        message: ok ? "Latency within limit" : "Latency exceeds limit",
      });
    }
    if (this.filters.lifecycle?.version_pinning_required && model.deprecated) {
      passed = false;
      rule_evaluations.push({
        rule_id: "lifecycle",
        category: "lifecycle",
        decision: DECISION_FAIL,
        expected: "not deprecated",
        actual: "deprecated",
        message: "Model deprecated",
      });
    }

    return {
      provider_id: providerId,
      model_id: model.model_id,
      passed,
      rule_evaluations,
    };
  }

  /**
   * Human-readable summary (Req 3 §4): "Selected because:" + ✔/✖ lines + overall score.
   */
  generateSummary(providerEval: ProviderEvaluation, modelEval: ModelEvaluation, score?: number): string {
    const reasons: string[] = [];
    for (const r of [...providerEval.rule_evaluations, ...modelEval.rule_evaluations]) {
      if (r.decision === DECISION_PASS) reasons.push(`✔ ${r.message}`);
      else if (r.decision === DECISION_FAIL) reasons.push(`✖ ${r.message}`);
      else if (r.decision === DECISION_PARTIAL) reasons.push(`◐ ${r.message}`);
    }
    let summary = "Selected because:\n" + (reasons.length ? reasons.join("\n") : "All constraints met.");
    if (score != null) summary += `\nOverall score: ${score.toFixed(3)}`;
    return summary;
  }

  /**
   * Deterministic score from optimization_preferences weights (reliability, cost, capability, performance).
   */
  private computeScore(provider: MockProviderEntry, model: MockModelEntry): number {
    const w: OptimizationPreferences = this.filters.optimization_preferences ?? {};
    const relW = w.reliability_weight ?? 0.25;
    const costW = w.cost_weight ?? 0.25;
    const capW = w.model_quality_weight ?? 0.25;
    const perfW = w.performance_weight ?? 0.25;

    const r = this.filters.reliability;
    const minSla = r?.min_sla_percent ?? 99;
    const reliabilityScore = Math.min(1, provider.published_sla_percent / minSla);

    const costCap = this.filters.cost?.max_cost_per_million_tokens_usd ?? 100;
    const costScore = Math.max(0, Math.min(1, costCap / model.output_cost_per_million_tokens_usd));

    const minCtx = this.filters.model_capability?.min_context_window_tokens ?? 32000;
    const capabilityScore = Math.min(1, model.max_context_tokens / minCtx);

    const maxLat = this.filters.performance?.max_p95_latency_ms ?? 2000;
    const performanceScore = maxLat > 0 && model.p95_latency_ms <= maxLat ? 1 : Math.max(0, 1 - model.p95_latency_ms / maxLat);

    return reliabilityScore * relW + costScore * costW + capabilityScore * capW + performanceScore * perfW;
  }

  /**
   * Build ExplainableMatch[]: filter catalog by provider/model rules, score, sort, attach summary.
   * Result is shown in Results List and "Why this model?" drill-down (Req 3 §6).
   */
  build(): ExplainableMatch[] {
    const results: ExplainableMatch[] = [];

    for (const provider of this.catalog) {
      const providerEval = this.evaluateProviderWithTrace(provider);
      if (!providerEval.passed) continue;

      for (const model of provider.models) {
        const modelEval = this.evaluateModelWithTrace(provider.provider_id, model);
        if (!modelEval.passed) continue;

        const score = this.computeScore(provider, model);
        const summary = this.generateSummary(providerEval, modelEval, score);

        results.push({
          provider_id: provider.provider_id,
          model_id: model.model_id,
          final_score: score,
          summary,
          provider_evaluation: providerEval,
          model_evaluation: modelEval,
          model_display_name: model.name,
          provider_display_name: provider.provider_name,
          price_per_million: model.output_cost_per_million_tokens_usd,
          context_window: model.max_context_tokens,
          latency_ms: model.p95_latency_ms,
          speed_tok_per_sec: model.p95_latency_ms > 0 ? Math.round(100000 / model.p95_latency_ms) : undefined,
        });
      }
    }

    return results.sort((a, b) => (b.final_score ?? 0) - (a.final_score ?? 0));
  }
}
