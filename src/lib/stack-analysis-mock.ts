/**
 * Mock helpers for Stack Analysis (chat + form hybrid) workflow.
 * Intent extraction and derived metrics are client-side mocks; replace with real backend when available.
 */

export interface DetectedIntent {
  tags: string[];
  summary: string;
}

/**
 * Mock intent extraction from user message: keyword-based detection.
 */
export function mockExtractIntent(message: string): DetectedIntent {
  const lower = message.toLowerCase();
  const tags: string[] = [];
  if (/\brag\b|retrieval|embedding|vector|chunk/.test(lower)) tags.push("RAG system");
  if (/\binternal\b|employees?|staff|team\b/.test(lower)) tags.push("Internal users");
  if (/\bpdf|doc|document|slack|transcript|ingest|index/.test(lower)) tags.push("Multi-doc ingest");
  if (/\bscale\b|users?\b|employees?/.test(lower) && !tags.includes("Internal users")) tags.push("User scale");
  if (/\bassistant\b|chatbot|bot\b/.test(lower)) tags.push("Assistant / chatbot");
  if (tags.length === 0) tags.push("General workload");
  return {
    tags,
    summary: tags.join(", "),
  };
}

export interface UsageModel {
  queriesPerUserPerDay: number;
  users: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  maxContextWindow: number;
}

export interface DocumentProfile {
  avgDocSizeMb: number;
  pagesPerDoc: number;
  chunkSize: number;
  embeddingModel: string;
}

export interface DerivedMetrics {
  tokensOpenAI: number;
  tokensClaude: number;
  chunkCount: number;
  embeddingsFootprintMb: number;
  estimatedQpm: number;
}

/**
 * Mock derived metrics from usage model and optional document profile.
 */
export function mockDerivedMetrics(
  usage: UsageModel,
  document?: DocumentProfile | null
): DerivedMetrics {
  const totalQueriesPerDay = usage.queriesPerUserPerDay * usage.users;
  const qpm = Math.ceil((totalQueriesPerDay / (24 * 60)) * 1.2); // ~20% peak factor
  const tokensPerDay = totalQueriesPerDay * (usage.avgInputTokens + usage.avgOutputTokens);
  const tokensOpenAI = Math.round(tokensPerDay * 1.02 * 30); // ~2% overhead, 30 days
  const tokensClaude = Math.round(tokensOpenAI * 0.87);
  const chunkCount = document
    ? Math.ceil((tokensPerDay * 30 * 0.4) / document.chunkSize)
    : Math.ceil(tokensOpenAI / 1024);
  const embeddingsMb = Math.ceil((chunkCount * 1536 * 4) / (1024 * 1024)); // rough embedding size
  return {
    tokensOpenAI,
    tokensClaude,
    chunkCount,
    embeddingsFootprintMb: Math.max(100, embeddingsMb),
    estimatedQpm: qpm,
  };
}

/**
 * Build a minimal AIStackFilter from workflow state for the analyze API.
 */
import type { AIStackFilter } from "./stack-analyzer-types.js";

export function buildFilterFromWorkflow(
  usage: UsageModel,
  _document?: DocumentProfile | null
): AIStackFilter {
  return {
    model_capability: {
      min_context_window_tokens: usage.maxContextWindow,
      usage_styles: ["search_rag", "conversation"],
    },
    performance: {
      max_p95_latency_ms: 1000,
      streaming_required: true,
    },
    cost: {
      max_cost_per_million_tokens_usd: 50,
    },
  };
}
