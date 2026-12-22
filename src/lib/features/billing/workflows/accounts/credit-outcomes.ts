import { CREDIT_COSTS } from "./credit-costs";

/** Default assumptions for outcome translation on pricing/marketing. */
export const DEFAULT_SAMPLES_PER_EVAL_RUN = 1_000;
export const DEFAULT_MODELS_PER_EVAL_RUN = 1;

export interface CreditOutcomeSummary {
  credits: number;
  evalRuns: number;
  quickCompareAnswers: number;
  evalRunsLabel: string;
  quickCompareAnswersLabel: string;
  shortSummary: string;
}

function formatCount(n: number): string {
  if (n >= 1_000_000) {
    const millions = n / 1_000_000;
    return millions >= 10
      ? `${Math.round(millions).toLocaleString()} million`
      : `${millions.toFixed(1)} million`;
  }
  if (n >= 10_000) {
    return `${Math.round(n / 1_000).toLocaleString()}k`;
  }
  return Math.max(0, Math.floor(n)).toLocaleString();
}

/**
 * Credits → approximate full benchmark runs (default 1,000 samples × 1 model).
 */
export function creditsToEvalRuns(
  credits: number,
  samplesPerRun = DEFAULT_SAMPLES_PER_EVAL_RUN,
  modelsPerRun = DEFAULT_MODELS_PER_EVAL_RUN,
): number {
  const costPerRun =
    samplesPerRun * modelsPerRun * CREDIT_COSTS.benchmarkTestCase;
  if (costPerRun <= 0) return 0;
  return Math.floor(credits / costPerRun);
}

/**
 * Credits → Quick Compare answers (one model answering one prompt).
 */
export function creditsToQuickCompareAnswers(credits: number): number {
  return Math.floor(credits / CREDIT_COSTS.quickCompareRun);
}

export function formatCreditOutcomes(
  credits: number,
  options?: {
    samplesPerRun?: number;
    modelsPerRun?: number;
  },
): CreditOutcomeSummary {
  const samplesPerRun =
    options?.samplesPerRun ?? DEFAULT_SAMPLES_PER_EVAL_RUN;
  const modelsPerRun = options?.modelsPerRun ?? DEFAULT_MODELS_PER_EVAL_RUN;
  const evalRuns = creditsToEvalRuns(credits, samplesPerRun, modelsPerRun);
  const quickCompareAnswers = creditsToQuickCompareAnswers(credits);
  const answersPerRun = samplesPerRun * modelsPerRun;

  const evalRunsLabel = `≈ ${formatCount(evalRuns)} benchmark run${evalRuns === 1 ? "" : "s"} of ${formatCount(answersPerRun)} answer${answersPerRun === 1 ? "" : "s"}`;
  const quickCompareAnswersLabel = `${quickCompareAnswers.toLocaleString()} Quick Compare answer${quickCompareAnswers === 1 ? "" : "s"}`;

  const shortSummary =
    credits <= 0
      ? "No credits remaining"
      : `${evalRunsLabel}, or ${quickCompareAnswersLabel}`;

  return {
    credits,
    evalRuns,
    quickCompareAnswers,
    evalRunsLabel,
    quickCompareAnswersLabel,
    shortSummary,
  };
}
