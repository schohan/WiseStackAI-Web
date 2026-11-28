import type { ScenarioRunner } from "./types";

/** Long sleep so cancel API can abort mid-flight. */
export const cancelWhileRunning: ScenarioRunner = async (ctx) => {
  const { payload, registry, abortSignal, clock } = ctx;
  const runId = payload.run_id;

  try {
    registry.setStatus(runId, "running", { progress: 0.1, message: "long-running mock job" });
    await clock.sleep(30_000, abortSignal);
    const { generateJobResults } = await import("../result-generator");
    const stored = generateJobResults(payload);
    registry.setStatus(runId, "completed", {
      progress: 1,
      completedAt: clock.now(),
      results: stored,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      registry.setStatus(runId, "cancelled", {
        message: "cancelled by client",
        completedAt: clock.now(),
      });
      return;
    }
    throw err;
  }
};
