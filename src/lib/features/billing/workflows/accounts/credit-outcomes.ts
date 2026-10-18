import { CREDIT_COSTS } from "./credit-costs";

/** Default assumptions for outcome translation on pricing/marketing. */
export const DEFAULT_SAMPLES_PER_EVAL_RUN = 1_000;
export const DEFAULT_MODELS_PER_EVAL_RUN = 1;

export interface CreditOutcomeSummary {
  credits: number;
  evalRuns: number;
  monitoredInteractions: number;
  evalRunsLabel: string;
  monitoredInteractionsLabel: string;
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
 * Credits → approximate full evaluation runs (default 1,000 samples × 1 model).
 */
export function creditsToEvalRuns(
  credits: number,
  samplesPerRun = DEFAULT_SAMPLES_PER_EVAL_RUN,
  modelsPerRun = DEFAULT_MODELS_PER_EVAL_RUN,
): number {
  const costPerRun =
    samplesPerRun * modelsPerRun * CREDIT_COSTS.evaluationTestCase;
  if (costPerRun <= 0) return 0;
  return Math.floor(credits / costPerRun);
}

/**
 * Credits → approximate monitored production interactions.
 */
export function creditsToMonitoredInteractions(credits: number): number {
  return Math.floor(credits / CREDIT_COSTS.driftMonitorInteraction);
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
  const monitoredInteractions = creditsToMonitoredInteractions(credits);

  const evalRunsLabel = `≈ ${formatCount(evalRuns)} evaluation run${evalRuns === 1 ? "" : "s"}`;
  const monitoredInteractionsLabel = `≈ ${formatCount(monitoredInteractions)} monitored interaction${monitoredInteractions === 1 ? "" : "s"}`;

  const shortSummary =
    credits <= 0
      ? "No credits remaining"
      : `${evalRunsLabel} or ${monitoredInteractionsLabel}`;

  return {
    credits,
    evalRuns,
    monitoredInteractions,
    evalRunsLabel,
    monitoredInteractionsLabel,
    shortSummary,
  };
}

/** Multi-line block for plan cards. */
export function formatPlanCreditOutcomes(credits: number): string {
  if (credits <= 0) return "";
  const o = formatCreditOutcomes(credits);
  return `${credits.toLocaleString()} credits included\n${o.evalRunsLabel}\nor\n${o.monitoredInteractionsLabel}\nor any combination of both`;
}
