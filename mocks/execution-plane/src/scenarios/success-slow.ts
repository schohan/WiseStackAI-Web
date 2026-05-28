import { generateJobResults } from "../result-generator";
import type { ScenarioRunner } from "./types";

/** ~3s run with intermediate progress for UI polling demos. */
export const successSlow: ScenarioRunner = async (ctx) => {
  const { payload, registry, abortSignal, clock, logger } = ctx;
  const runId = payload.run_id;

  try {
    registry.setStatus(runId, "running", { progress: 0, message: "starting" });
    await clock.sleep(800, abortSignal);
    registry.setStatus(runId, "running", { progress: 0.35, message: "evaluating samples" });
    await clock.sleep(1200, abortSignal);
    registry.setStatus(runId, "running", { progress: 0.7, message: "aggregating metrics" });
    await clock.sleep(1000, abortSignal);

    const stored = generateJobResults(payload);
    registry.setStatus(runId, "completed", {
      progress: 1,
      message: "execution finished",
      completedAt: clock.now(),
      results: stored,
    });
    logger.info({ runId }, "success-slow complete");
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      registry.setStatus(runId, "cancelled", {
        message: "scenario aborted",
        completedAt: clock.now(),
      });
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
