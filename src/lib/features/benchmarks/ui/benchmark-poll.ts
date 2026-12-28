import { refreshCreditBalance } from "../../billing/workflows/accounts/credit-balance-events";
import type { BenchmarkStatus } from "../workflows/runs/benchmark.schema";
import { jobAttemptBudget } from "../../../job-retries";

const TERMINAL: BenchmarkStatus[] = ["completed", "failed", "cancelled"];

export interface PollBenchmarkOptions {
  intervalMs?: number;
  maxAttempts?: number;
  onTick?: (benchmark: Record<string, unknown> & { status: BenchmarkStatus }) => void;
}

/**
 * Polls the org benchmark API until the run reaches a terminal status.
 */
export async function pollBenchmarkUntilDone(
  orgId: string,
  benchmarkId: string,
  options: PollBenchmarkOptions = {},
): Promise<{ status: BenchmarkStatus; benchmark: Record<string, unknown> }> {
  const intervalMs = options.intervalMs ?? 1500;
  const maxAttempts = options.maxAttempts ?? jobAttemptBudget(undefined) * 40;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}`);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as Record<string, string>;
      throw new Error(data.error ?? `Failed to load benchmark (${res.status})`);
    }
    const benchmark = (await res.json()) as Record<string, unknown> & {
      status: BenchmarkStatus;
    };
    options.onTick?.(benchmark);
    if (TERMINAL.includes(benchmark.status)) {
      void refreshCreditBalance();
      return { status: benchmark.status, benchmark };
    }
    if (attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  throw new Error("Benchmark timed out while waiting for completion");
}

export function progressPercent(
  progress: { completed: number; total: number } | undefined,
): number | null {
  if (!progress || progress.total <= 0) return null;
  return Math.min(100, Math.round((progress.completed / progress.total) * 100));
}

const ACTIVE: BenchmarkStatus[] = ["queued", "running"];

export function isActiveRunStatus(status: string): boolean {
  return ACTIVE.includes(status as BenchmarkStatus);
}

/** Start polling a run; returns a stop function. Stops after repeated failed checks. */
export function startBenchmarkRunPolling(
  orgId: string,
  runId: string,
  onUpdate: (benchmark: Record<string, unknown> & { status: BenchmarkStatus }) => void,
  intervalMs = 1500,
  maxConsecutiveFailures = jobAttemptBudget(undefined),
): () => void {
  let stopped = false;

  async function tick() {
    let failures = 0;
    while (!stopped) {
      let benchmark: (Record<string, unknown> & { status: BenchmarkStatus }) | null = null;
      try {
        const res = await fetch(`/api/orgs/${orgId}/benchmarks/${runId}`);
        if (res.ok) {
          benchmark = (await res.json()) as Record<string, unknown> & {
            status: BenchmarkStatus;
          };
          onUpdate(benchmark);
          if (TERMINAL.includes(benchmark.status)) {
            void refreshCreditBalance();
            return;
          }
          failures = typeof benchmark.errorMessage === "string" && benchmark.errorMessage.trim()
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
          ...(benchmark ?? { status: "running" as BenchmarkStatus }),
          status: benchmark?.status ?? "running",
          errorMessage:
            typeof benchmark?.errorMessage === "string" && benchmark.errorMessage.trim()
              ? benchmark.errorMessage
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
