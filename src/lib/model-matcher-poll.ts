import type { ModelTrialStatus } from "./modules/model-trials/model-trial.schema";

const TERMINAL: ModelTrialStatus[] = ["completed", "failed", "cancelled"];

export interface PollTrialOptions {
  intervalMs?: number;
  maxAttempts?: number;
  onTick?: (trial: Record<string, unknown> & { status: ModelTrialStatus }) => void;
}

export async function pollTrialUntilDone(
  orgId: string,
  trialId: string,
  options: PollTrialOptions = {},
): Promise<{ status: ModelTrialStatus; trial: Record<string, unknown> }> {
  const intervalMs = options.intervalMs ?? 1200;
  const maxAttempts = options.maxAttempts ?? 120;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(`/api/orgs/${orgId}/trials/${trialId}`);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as Record<string, string>;
      throw new Error(data.error ?? `Failed to load trial (${res.status})`);
    }
    const data = (await res.json()) as { trial: Record<string, unknown> & { status: ModelTrialStatus } };
    const trial = data.trial;
    options.onTick?.(trial);
    if (TERMINAL.includes(trial.status)) {
      return { status: trial.status, trial };
    }
    if (attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  throw new Error("Trial timed out while waiting for completion");
}

export function startTrialPolling(
  orgId: string,
  trialId: string,
  onUpdate: (trial: Record<string, unknown> & { status: ModelTrialStatus }) => void,
  intervalMs = 1200,
): () => void {
  let stopped = false;

  async function tick() {
    while (!stopped) {
      try {
        const res = await fetch(`/api/orgs/${orgId}/trials/${trialId}`);
        if (res.ok) {
          const data = (await res.json()) as {
            trial: Record<string, unknown> & { status: ModelTrialStatus };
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
