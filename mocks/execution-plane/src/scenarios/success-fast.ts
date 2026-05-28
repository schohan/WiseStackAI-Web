import { generateJobResults } from "../result-generator";
import type { ScenarioRunner } from "./types";

/** queued → running (~150ms) → completed with full results. */
export const successFast: ScenarioRunner = async (ctx) => {
  const { payload, registry, abortSignal, clock, logger } = ctx;
  const runId = payload.run_id;

  try {
    registry.setStatus(runId, "running", {
      progress: 0,
      message: "execution started",
    });

    await clock.sleep(150, abortSignal);

    const stored = generateJobResults(payload);
    registry.setStatus(runId, "completed", {
      progress: 1,
      message: "execution finished",
      completedAt: clock.now(),
      results: stored,
    });
    logger.info({ runId }, "success-fast complete");
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      registry.setStatus(runId, "cancelled", {
        message: "scenario aborted",
        completedAt: clock.now(),
      });
      logger.info({ runId }, "success-fast aborted");
      return;
    }
    registry.setStatus(runId, "failed", {
      message: (err as Error).message,
      completedAt: clock.now(),
      errorMessage: (err as Error).message,
    });
    throw err;
  }
};
