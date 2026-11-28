import type { ScenarioRunner } from "./types";

/** Transitions to failed after a short running phase. */
export const failRun: ScenarioRunner = async (ctx) => {
  const { payload, registry, abortSignal, clock } = ctx;
  const runId = payload.run_id;

  registry.setStatus(runId, "running", { progress: 0.2, message: "starting evaluation" });
  await clock.sleep(200, abortSignal);
  registry.setStatus(runId, "failed", {
    progress: 0.2,
    message: "mock execution failure",
    completedAt: clock.now(),
    errorMessage: "mock_execution_failed",
  });
};
