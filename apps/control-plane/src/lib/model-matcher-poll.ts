import type { ModelMatcherStatus } from "./features/model-matcher/workflows/matcher/model-matcher.schema";

/**
 * A completed match is still in progress until the execution plane has
 * persisted outputs. Stopping on the status alone leaves the page on an
 * empty comparison until the next full load.
 */
export function modelMatcherPollSettled(trial: {
  status: ModelMatcherStatus;
  outputs?: unknown;
}): boolean {
  if (trial.status === "failed" || trial.status === "cancelled") return true;
  if (trial.status !== "completed") return false;
  return Array.isArray(trial.outputs) && trial.outputs.length > 0;
}

export interface PollModelMatcherOptions {
  intervalMs?: number;
  maxAttempts?: number;
  onTick?: (trial: Record<string, unknown> & { status: ModelMatcherStatus }) => void;
}

export async function pollModelMatcherUntilDone(
  orgId: string,
  trialId: string,
  options: PollModelMatcherOptions = {},
): Promise<{ status: ModelMatcherStatus; trial: Record<string, unknown> }> {
  const intervalMs = options.intervalMs ?? 1200;
  const maxAttempts = options.maxAttempts ?? 120;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(`/api/orgs/${orgId}/model-matcher/${trialId}`);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as Record<string, string>;
      throw new Error(data.error ?? `Failed to load match (${res.status})`);
    }
    const data = (await res.json()) as { trial: Record<string, unknown> & { status: ModelMatcherStatus } };
    const trial = data.trial;
    options.onTick?.(trial);
    if (modelMatcherPollSettled(trial)) {
      return { status: trial.status, trial };
    }
    if (attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  throw new Error("Match timed out while waiting for completion");
}

export function startModelMatcherPolling(
  orgId: string,
  trialId: string,
  onUpdate: (trial: Record<string, unknown> & { status: ModelMatcherStatus }) => void,
  intervalMs = 1200,
): () => void {
  let stopped = false;

  async function tick() {
    while (!stopped) {
      try {
        const res = await fetch(`/api/orgs/${orgId}/model-matcher/${trialId}`);
        if (res.ok) {
          const data = (await res.json()) as {
            trial: Record<string, unknown> & { status: ModelMatcherStatus };
          };
          if (stopped) return;
          onUpdate(data.trial);
          if (modelMatcherPollSettled(data.trial)) return;
        }
      } catch {
        // keep polling
      }
      if (stopped) return;
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  void tick();
  return () => {
    stopped = true;
  };
}
