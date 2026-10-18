import type { ModelMatcherStatus } from "./features/model-matcher/workflows/matcher/model-matcher.schema";

const TERMINAL: ModelMatcherStatus[] = ["completed", "failed", "cancelled"];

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
    if (TERMINAL.includes(trial.status)) {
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
          onUpdate(data.trial);
          if (TERMINAL.includes(data.trial.status)) return;
        }
      } catch {
        // keep polling
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  void tick();
  return () => {
    stopped = true;
  };
}
