import type { EvaluationStatus } from "./modules/evaluations/evaluation.schema";

const TERMINAL: EvaluationStatus[] = ["completed", "failed", "cancelled"];

export interface PollEvaluationOptions {
  intervalMs?: number;
  maxAttempts?: number;
  onTick?: (evaluation: Record<string, unknown> & { status: EvaluationStatus }) => void;
}

/**
 * Polls the org evaluation API until the run reaches a terminal status.
 */
export async function pollEvaluationUntilDone(
  orgId: string,
  evaluationId: string,
  options: PollEvaluationOptions = {},
): Promise<{ status: EvaluationStatus; evaluation: Record<string, unknown> }> {
  const intervalMs = options.intervalMs ?? 1500;
  const maxAttempts = options.maxAttempts ?? 120;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}`);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as Record<string, string>;
      throw new Error(data.error ?? `Failed to load evaluation (${res.status})`);
    }
    const evaluation = (await res.json()) as Record<string, unknown> & {
      status: EvaluationStatus;
    };
    options.onTick?.(evaluation);
    if (TERMINAL.includes(evaluation.status)) {
      return { status: evaluation.status, evaluation };
    }
    if (attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  throw new Error("Evaluation timed out while waiting for completion");
}

export function progressPercent(
  progress: { completed: number; total: number } | undefined,
): number | null {
  if (!progress || progress.total <= 0) return null;
  return Math.min(100, Math.round((progress.completed / progress.total) * 100));
}
