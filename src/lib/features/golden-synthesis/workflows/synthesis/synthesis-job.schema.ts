/** Job type for a golden synthesis run in the job queue. */
export const GOLDEN_SYNTHESIS_JOB = "golden_synthesis";

/** At most one active job per synthesis job. */
export function goldenSynthesisActiveKey(synthesisJobId: string): string {
  return `${GOLDEN_SYNTHESIS_JOB}:${synthesisJobId}`;
}

/**
 * What a worker needs to run a synthesis job. Everything else (mode, options, documents,
 * model) is read from the synthesis job itself, which doesn't change while it runs.
 */
export interface GoldenSynthesisJobPayload {
  organizationId: string;
  synthesisJobId: string;
  /** Sample drafts without calling a model (INFERENCE_MODE=mock when queued). */
  mock: boolean;
}
