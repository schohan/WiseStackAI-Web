/**
 * V2 Analyze workflows: workload → filter mapping and leaderboard fetch.
 * Aligned with docs/requirements/v2/2.user-flows.md and architecture.
 */

import type { AIStackFilter, ExplainableMatch, ModelCapabilityFilter, OptimizationPreferences } from "./stack-analyzer-types.js";
import { analyze } from "./stack-analyzer-api.js";

/** Workload types (first-class from v2 user flows). */
export const WORKLOAD_TYPES = [
  { id: "summarization", label: "Summarization", description: "Document and content summarization" },
  { id: "rag", label: "RAG (Retrieval + Generation)", description: "Retrieval-augmented generation" },
  { id: "agentic", label: "Agentic workflows", description: "Agents and tool use" },
  { id: "chat", label: "Chat assistants", description: "Conversational AI" },
  { id: "classification", label: "Classification / extraction", description: "Structured extraction and classification" },
  { id: "semantic_search", label: "Semantic search", description: "Embeddings and search" },
  { id: "multimodal", label: "Multimodal (vision/audio)", description: "Vision, audio, and multimodal" },
] as const;

export type WorkloadId = (typeof WORKLOAD_TYPES)[number]["id"];

/** Priority (intent-based refinement). */
export const PRIORITY_OPTIONS = [
  { id: "quality", label: "Best quality" },
  { id: "cost", label: "Lowest cost" },
  { id: "latency", label: "Lowest latency" },
  { id: "balanced", label: "Balanced" },
] as const;

export type PriorityId = (typeof PRIORITY_OPTIONS)[number]["id"];

/** Scale (rough). */
export const SCALE_OPTIONS = [
  { id: "prototype", label: "Prototype" },
  { id: "team", label: "Team" },
  { id: "org", label: "Org-wide" },
  { id: "internet", label: "Internet-scale" },
] as const;

export type ScaleId = (typeof SCALE_OPTIONS)[number]["id"];

/** Map workload to supported_tasks / usage_styles for model_capability. */
const WORKLOAD_TO_TASKS: Record<WorkloadId, string[]> = {
  summarization: ["summarization"],
  rag: ["rag", "search_rag"],
  agentic: ["agents", "reasoning"],
  chat: ["conversation", "chat"],
  classification: ["classification", "extraction"],
  semantic_search: ["search_rag", "semantic_search"],
  multimodal: ["vision", "multimodal"],
};

/**
 * Build an AIStackFilter from workload and optional priority/scale.
 * Used for leaderboard and re-ranked results.
 */
export function workloadToFilter(
  workload: WorkloadId,
  priority?: PriorityId,
  scale?: ScaleId
): AIStackFilter {
  const tasks = WORKLOAD_TO_TASKS[workload] ?? ["chat", "rag"];
  const model_capability: ModelCapabilityFilter = {
    supported_tasks: tasks,
    usage_styles: tasks,
  };

  const optimization_preferences: OptimizationPreferences = {
    reliability_weight: 0.25,
    performance_weight: 0.25,
    cost_weight: 0.25,
    security_weight: 0.125,
    model_quality_weight: 0.125,
  };

  if (priority === "quality") {
    optimization_preferences.model_quality_weight = 0.5;
    optimization_preferences.performance_weight = 0.25;
    optimization_preferences.cost_weight = 0.1;
  } else if (priority === "cost") {
    optimization_preferences.cost_weight = 0.6;
    optimization_preferences.model_quality_weight = 0.15;
  } else if (priority === "latency") {
    optimization_preferences.performance_weight = 0.6;
    optimization_preferences.model_quality_weight = 0.15;
  }
  // "balanced" keeps defaults

  return {
    model_capability,
    optimization_preferences,
    cost: scale === "internet" ? { max_cost_per_million_tokens_usd: 5 } : undefined,
  };
}

/**
 * Fetch leaderboard (ranked ExplainableMatch[]) for a workload.
 * Optionally pass priority and scale for re-ranking.
 */
export async function getLeaderboard(
  workload: WorkloadId,
  options?: { priority?: PriorityId; scale?: ScaleId; limit?: number }
): Promise<ExplainableMatch[]> {
  const filter = workloadToFilter(workload, options?.priority, options?.scale);
  const results = await analyze(filter);
  const limit = options?.limit ?? 10;
  return results.slice(0, limit);
}
