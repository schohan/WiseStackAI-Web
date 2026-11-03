import type { EvaluationStatus } from "./features/evaluations/workflows/runs/evaluation.schema";
import { jobAttemptBudget } from "./job-retries";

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
  const maxAttempts = options.maxAttempts ?? jobAttemptBudget(undefined) * 40;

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

const ACTIVE: EvaluationStatus[] = ["queued", "running"];

export function isActiveRunStatus(status: string): boolean {
  return ACTIVE.includes(status as EvaluationStatus);
}

/** Start polling a run; returns a stop function. Stops after repeated failed checks. */
export function startEvaluationRunPolling(
  orgId: string,
  runId: string,
  onUpdate: (evaluation: Record<string, unknown> & { status: EvaluationStatus }) => void,
  intervalMs = 1500,
  maxConsecutiveFailures = jobAttemptBudget(undefined),
): () => void {
  let stopped = false;

  async function tick() {
    let failures = 0;
    while (!stopped) {
      let evaluation: (Record<string, unknown> & { status: EvaluationStatus }) | null = null;
      try {
        const res = await fetch(`/api/orgs/${orgId}/evaluations/${runId}`);
        if (res.ok) {
          evaluation = (await res.json()) as Record<string, unknown> & {
            status: EvaluationStatus;
          };
          onUpdate(evaluation);
          if (TERMINAL.includes(evaluation.status)) {
            return;
          }
          failures = typeof evaluation.errorMessage === "string" && evaluation.errorMessage.trim()
            ? failures + 1
            : 0;
        } else {
          failures += 1;
        }
      } catch {
        failures += 1;
      }
      if (failures >= maxConsecutiveFailures) {
        onUpdate({
          ...(evaluation ?? { status: "running" as EvaluationStatus }),
          status: evaluation?.status ?? "running",
          errorMessage:
            typeof evaluation?.errorMessage === "string" && evaluation.errorMessage.trim()
              ? evaluation.errorMessage
              : "Stopped checking this job after repeated errors.",
        });
        return;
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  void tick();
  return () => {
    stopped = true;
  };
}
