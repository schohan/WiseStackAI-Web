import { runSuccessScenario } from "./run-success";
import type { ScenarioRunner } from "./types";

/** ~150ms run for automated tests and quick local iteration. */
export const successFast: ScenarioRunner = async (ctx) => {
  await runSuccessScenario({
    runId: ctx.payload.run_id,
    payload: ctx.payload,
    registry: ctx.registry,
    abortSignal: ctx.abortSignal,
    clock: ctx.clock,
    logger: ctx.logger,
    durationMs: 150,
    scenarioLabel: "success-fast",
  });
};
