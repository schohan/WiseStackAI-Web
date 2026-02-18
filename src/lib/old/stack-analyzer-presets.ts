/**
 * Public preset definitions for Stack Analyzer (Req 4).
 * Canonical use-case presets: Agentic AI, Enterprise RAG, Regulated Workload.
 */

import type { PresetDefinition, AIStackFilter } from "./stack-analyzer-types.js";

const agenticFilter: AIStackFilter = {
  reliability: {
    min_sla_percent: 99.9,
    multi_region_required: true,
  },
  model_capability: {
    reasoning_optimized: true,
    tool_calling_supported: true,
    min_context_window_tokens: 16000,
    supported_tasks: ["agents"],
  },
  modality: { supported_modalities: ["text"] },
  safety_quality: { max_hallucination_risk: 2 },
  performance: {
    streaming_required: true,
    max_p95_latency_ms: 2000,
  },
  cost: {
    max_cost_per_million_tokens_usd: 20,
  },
  optimization_preferences: {
    reliability_weight: 0.3,
    model_quality_weight: 0.35,
    cost_weight: 0.15,
    performance_weight: 0.2,
  },
};

const enterpriseRagFilter: AIStackFilter = {
  security_compliance: {
    zero_data_retention_required: true,
  },
  model_capability: {
    supported_tasks: ["rag"],
    min_context_window_tokens: 16000,
  },
  observability: {
    per_request_tracing_required: true,
  },
  optimization_preferences: {
    security_weight: 0.35,
    reliability_weight: 0.25,
    model_quality_weight: 0.25,
    cost_weight: 0.15,
  },
};

const regulatedFilter: AIStackFilter = {
  security_compliance: {
    zero_data_retention_required: true,
    required_certifications: ["SOC2", "ISO27001"],
  },
  observability: {
    audit_logs_required: true,
  },
  lifecycle: {
    min_deprecation_notice_days: 180,
  },
  optimization_preferences: {
    security_weight: 0.45,
    reliability_weight: 0.35,
    cost_weight: 0.1,
    performance_weight: 0.1,
  },
};

export const PUBLIC_PRESETS: PresetDefinition[] = [
  {
    metadata: {
      preset_id: "agentic_ai",
      name: "Agentic AI Platform",
      description: "Optimized for autonomous, tool-using AI agents",
      target_use_case: "agentic_ai",
      assumptions: {
        latency: "Moderate latency acceptable",
        cost: "Balanced against reasoning quality",
        risk: "Low hallucination tolerance",
      },
      recommended_for: "Autonomous agents, tool use",
    },
    filter_template: agenticFilter,
  },
  {
    metadata: {
      preset_id: "enterprise_rag",
      name: "Enterprise RAG",
      description: "Retrieval-augmented generation over enterprise data",
      target_use_case: "enterprise_rag",
      assumptions: {
        hallucination: "Very low tolerance",
        security: "Enterprise-grade required",
        latency: "Moderate",
      },
      recommended_for: "Internal knowledge, RAG",
    },
    filter_template: enterpriseRagFilter,
  },
  {
    metadata: {
      preset_id: "regulated_workload",
      name: "Regulated Workload",
      description: "Strict compliance and auditability",
      target_use_case: "regulated_workload",
      assumptions: {
        compliance: "Non-negotiable",
        cost: "Secondary",
        vendors: "Approved only",
      },
      recommended_for: "Healthcare, finance",
    },
    filter_template: regulatedFilter,
  },
];

export const PRESET_BY_ID: Record<string, PresetDefinition> = Object.fromEntries(
  PUBLIC_PRESETS.map((p) => [p.metadata.preset_id, p])
);

const CUSTOM_PRESETS_KEY = "wisestack_custom_presets";

export function getCustomPresets(): PresetDefinition[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveCustomPreset(preset: PresetDefinition): void {
  const list = getCustomPresets();
  const existing = list.findIndex((p) => p.metadata.preset_id === preset.metadata.preset_id);
  if (existing >= 0) list.splice(existing, 1, preset);
  else list.push(preset);
  localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(list));
}

export function deleteCustomPreset(presetId: string): void {
  const list = getCustomPresets().filter((p) => p.metadata.preset_id !== presetId);
  localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(list));
}
