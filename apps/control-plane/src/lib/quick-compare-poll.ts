import type { QuickCompareStatus } from "./features/quick-compare/workflows/quick-compare/quick-compare.schema";

/**
 * A completed match is still in progress until the execution plane has
 * persisted outputs. Stopping on the status alone leaves the page on an
 * empty comparison until the next full load.
 */
export function quickComparePollSettled(trial: {
  status: QuickCompareStatus;
  outputs?: unknown;
}): boolean {
  if (trial.status === "failed" || trial.status === "cancelled") return true;
  if (trial.status !== "completed") return false;
  return Array.isArray(trial.outputs) && trial.outputs.length > 0;
}

export interface PollQuickCompareOptions {
  intervalMs?: number;
  maxAttempts?: number;
  onTick?: (trial: Record<string, unknown> & { status: QuickCompareStatus }) => void;
}

export async function pollQuickCompareUntilDone(
  orgId: string,
  trialId: string,
  options: PollQuickCompareOptions = {},
): Promise<{ status: QuickCompareStatus; trial: Record<string, unknown> }> {
  const intervalMs = options.intervalMs ?? 1200;
  const maxAttempts = options.maxAttempts ?? 120;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(`/api/orgs/${orgId}/quick-compare/${trialId}`);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as Record<string, string>;
      throw new Error(data.error ?? `Failed to load match (${res.status})`);
    }
    const data = (await res.json()) as { trial: Record<string, unknown> & { status: QuickCompareStatus } };
    const trial = data.trial;
    options.onTick?.(trial);
    if (quickComparePollSettled(trial)) {
      return { status: trial.status, trial };
    }
    if (attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  throw new Error("Match timed out while waiting for completion");
}

export function startQuickComparePolling(
  orgId: string,
  trialId: string,
  onUpdate: (trial: Record<string, unknown> & { status: QuickCompareStatus }) => void,
  intervalMs = 1200,
): () => void {
  let stopped = false;

  async function tick() {
    while (!stopped) {
      try {
        const res = await fetch(`/api/orgs/${orgId}/quick-compare/${trialId}`);
        if (res.ok) {
          const data = (await res.json()) as {
            trial: Record<string, unknown> & { status: QuickCompareStatus };
          };
          if (stopped) return;
          onUpdate(data.trial);
          if (quickComparePollSettled(data.trial)) return;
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
