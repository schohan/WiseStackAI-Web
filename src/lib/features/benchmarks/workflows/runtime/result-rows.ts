/** One scored unit (case × model × run) and the stored result row it becomes. */
import type { RecordScore } from "./benchmark-engine";

export interface UnitResult {
  modelId: string;
  sampleIndex: number;
  runIndex: number;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  scores: RecordScore;
  latencyMs: number;
  tokenCount: number;
  /** Null when it could not be worked out. */
  cost: number | null;
  promptTokens?: number;
  completionTokens?: number;
  cachedTokens?: number;
  reasoningTokens?: number;
  /** Set only when the provider reported the cost. */
  providerCostUsd?: number;
  finishReason?: string;
  nativeFinishReason?: string;
  generationId?: string;
  servedModel?: string;
  provider?: string;
  evaluatorEvidence?: Record<string, unknown>;
  judgeTokens?: number;
}

/** What `BenchmarkService.recordResults` stores per unit. */
export interface BenchmarkResultRow {
  model_id: string;
  sample_index: number;
  run_index: number;
  case_id?: string;
  case_kind?: string;
  tags?: string[];
  case_metadata?: Record<string, unknown>;
  attempt?: number;
  attempt_state?: "succeeded" | "failed" | "cancelled";
  attempt_error?: { code?: string; message: string };
  evaluator_evidence?: Record<string, unknown>;
  input: string;
  expected_output: string;
  actual_output: string;
  scores: Record<string, number>;
  metadata: {
    latency_ms: number;
    token_count: number;
    cost: number | null;
    prompt_tokens?: number;
    completion_tokens?: number;
    cached_tokens?: number;
    reasoning_tokens?: number;
    provider_cost_usd?: number;
    judge_tokens?: number;
    finish_reason?: string;
    native_finish_reason?: string;
    generation_id?: string;
    served_model?: string;
    provider?: string;
  };
}

function finite(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function resultRow(unit: UnitResult): BenchmarkResultRow {
  const optional = {
    prompt_tokens: finite(unit.promptTokens),
    completion_tokens: finite(unit.completionTokens),
    cached_tokens: finite(unit.cachedTokens),
    reasoning_tokens: finite(unit.reasoningTokens),
    provider_cost_usd: finite(unit.providerCostUsd),
    judge_tokens: finite(unit.judgeTokens),
    finish_reason: unit.finishReason || undefined,
    native_finish_reason: unit.nativeFinishReason || undefined,
    generation_id: unit.generationId || undefined,
    served_model: unit.servedModel || undefined,
    provider: unit.provider || undefined,
  };
  return {
    model_id: unit.modelId,
    sample_index: unit.sampleIndex,
    run_index: unit.runIndex,
    input: unit.input,
    expected_output: unit.expectedOutput,
    actual_output: unit.actualOutput,
    scores: Object.fromEntries(Object.entries(unit.scores.scores).filter(([, value]) => Number.isFinite(value))),
    metadata: {
      latency_ms: finite(unit.latencyMs) ?? 0,
      token_count: finite(unit.tokenCount) ?? 0,
      cost: finite(unit.cost ?? undefined) ?? null,
      ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)),
    },
    ...(unit.evaluatorEvidence ? { evaluator_evidence: unit.evaluatorEvidence } : {}),
  };
}
