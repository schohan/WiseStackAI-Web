import { generateJobResults } from "../result-generator";
import type { JobRegistry } from "../job-registry";
import type { EvalSubmitPayload } from "../result-generator";
import type { Logger } from "../logger";
import type { Clock } from "./types";

const PROGRESS_TICK_MS = 30_000;

interface RunSuccessOptions {
  runId: string;
  payload: EvalSubmitPayload;
  registry: JobRegistry;
  abortSignal: AbortSignal;
  clock: Clock;
  logger: Logger;
  durationMs: number;
  scenarioLabel: string;
}

/** queued → running (for durationMs) → completed with generated results. */
export async function runSuccessScenario(options: RunSuccessOptions): Promise<void> {
  const { runId, payload, registry, abortSignal, clock, logger, durationMs, scenarioLabel } =
    options;

  try {
    registry.setStatus(runId, "running", {
      progress: 0,
      message: "execution started",
    });

    let elapsed = 0;
    while (elapsed < durationMs) {
      const chunk = Math.min(PROGRESS_TICK_MS, durationMs - elapsed);
      await clock.sleep(chunk, abortSignal);
      elapsed += chunk;
      const progress = Math.min(0.95, elapsed / durationMs);
      registry.setStatus(runId, "running", {
        progress,
        message: `evaluating (${Math.round(progress * 100)}%)`,
      });
    }

    const stored = generateJobResults(payload);
    registry.setStatus(runId, "completed", {
      progress: 1,
      message: "execution finished",
      completedAt: clock.now(),
      results: stored,
    });
    logger.info({ runId, durationMs }, `${scenarioLabel} complete`);
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      registry.setStatus(runId, "cancelled", {
        message: "scenario aborted",
        completedAt: clock.now(),
      });
      logger.info({ runId }, `${scenarioLabel} aborted`);
      return;
    }
    registry.setStatus(runId, "failed", {
      message: (err as Error).message,
      completedAt: clock.now(),
      errorMessage: (err as Error).message,
    });
    throw err;
  }
}
