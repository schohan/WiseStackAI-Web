/**
 * Credit cost table — single internal currency for all billable operations.
 * 1 credit ≈ $0.01 internal cost budget (see plan-config.ts).
 */

export interface EvalCheckFlags {
  judgeScoring?: boolean;
  toxicityCheck?: boolean;
  hallucinationCheck?: boolean;
  ragGroundingCheck?: boolean;
}

export const CREDIT_COSTS = {
  /** Single evaluation test case (model × sample). */
  evaluationTestCase: 1,
  judgeScoring: 0.5,
  toxicityCheck: 0.5,
  hallucinationCheck: 1,
  ragGroundingCheck: 1,
  /** Drift: monitor one production interaction. */
  driftMonitorInteraction: 0.1,
  /** Drift: quality analysis per interaction. */
  driftQualityAnalysis: 0.2,
  /** Drift: safety analysis per interaction. */
  driftSafetyAnalysis: 0.2,
  /** Drift re-eval discount multiplier vs full eval cost. */
  driftReEvalDiscount: 0.5,
  /** Storage: 1 GB for 1 month above plan allowance. */
  storageGbMonth: 100,
  /** Archive old run. */
  archiveRun: 10,
  /** Credits per synthesized golden (charged on successful generation). */
  goldenSynthesisPerGolden: 2,
  /** Credits per source document parsed for synthesis. */
  goldenSynthesisPerDocument: 1,
  /** Credits per model in a Model Matcher run (one prompt × N models). */
  modelMatcherRun: 1,
  /** One prompt against one registry model. */
  quickPrompt: 1,
} as const;

/**
 * Estimate credits for an evaluation run including optional checks.
 */
export function estimateEvaluationCredits(
  modelCount: number,
  sampleCount: number,
  checks: EvalCheckFlags = {},
  options?: { runsPerSample?: number; driftReEval?: boolean },
): number {
  const runs = options?.runsPerSample ?? 1;
  const baseUnits = modelCount * sampleCount * runs;
  let total = baseUnits * CREDIT_COSTS.evaluationTestCase;

  if (checks.judgeScoring) {
    total += baseUnits * CREDIT_COSTS.judgeScoring;
  }
  if (checks.toxicityCheck) {
    total += baseUnits * CREDIT_COSTS.toxicityCheck;
  }
  if (checks.hallucinationCheck) {
    total += baseUnits * CREDIT_COSTS.hallucinationCheck;
  }
  if (checks.ragGroundingCheck) {
    total += baseUnits * CREDIT_COSTS.ragGroundingCheck;
  }

  if (options?.driftReEval) {
    total = Math.ceil(total * CREDIT_COSTS.driftReEvalDiscount);
  }

  return Math.max(0, Math.ceil(total));
}

export function estimateDriftMonitorCredits(
  interactionCount: number,
  options?: { qualityAnalysis?: boolean; safetyAnalysis?: boolean },
): number {
  let total = interactionCount * CREDIT_COSTS.driftMonitorInteraction;
  if (options?.qualityAnalysis) {
    total += interactionCount * CREDIT_COSTS.driftQualityAnalysis;
  }
  if (options?.safetyAnalysis) {
    total += interactionCount * CREDIT_COSTS.driftSafetyAnalysis;
  }
  return Math.ceil(total);
}

export function estimateStorageOverageCredits(overageGb: number): number {
  if (overageGb <= 0) return 0;
  return Math.ceil(overageGb * CREDIT_COSTS.storageGbMonth);
}

/** Estimate credits for a golden synthesis job before starting. */
export function estimateSynthesisCredits(input: {
  contextCount: number;
  documentCount: number;
  maxGoldensPerContext: number;
}): number {
  const estimatedGoldens = input.contextCount * input.maxGoldensPerContext;
  return (
    estimatedGoldens * CREDIT_COSTS.goldenSynthesisPerGolden +
    input.documentCount * CREDIT_COSTS.goldenSynthesisPerDocument
  );
}

/** Estimate credits for a Model Matcher (one prompt against N models). */
export function estimateModelMatcherCredits(modelCount: number): number {
  return Math.max(0, Math.ceil(modelCount * CREDIT_COSTS.modelMatcherRun));
}

/** Credits charged to run one prompt against a single registry model. */
export function estimateQuickPromptCredits(): number {
  return CREDIT_COSTS.quickPrompt;
}

const JUDGE_METRIC_IDS = new Set([
  "faithfulness",
  "factual_correctness",
  "answer_relevancy",
  "contextual_precision",
  "contextual_recall",
  "contextual_relevancy",
]);

/** Infer optional eval check costs from configured metrics. */
export function evalChecksFromMetrics(metrics: string[]): EvalCheckFlags {
  const lower = metrics.map((m) => m.toLowerCase());
  return {
    judgeScoring: lower.some((metric) => metric.includes("judge") || JUDGE_METRIC_IDS.has(metric)),
    toxicityCheck: lower.some((m) => m.includes("toxicity")),
    hallucinationCheck: lower.some(
      (m) => m.includes("hallucination") || m === "hallucinationrate",
    ),
    ragGroundingCheck: lower.some(
      (m) => m.includes("grounding") || m.includes("rag"),
    ),
  };
}
