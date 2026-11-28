import { runSuccessScenario } from "./run-success";
import type { ScenarioRunner } from "./types";

/** ~3s run with intermediate progress for UI polling demos. */
export const successSlow: ScenarioRunner = async (ctx) => {
  await runSuccessScenario({
    runId: ctx.payload.run_id,
    payload: ctx.payload,
    registry: ctx.registry,
    abortSignal: ctx.abortSignal,
    clock: ctx.clock,
    logger: ctx.logger,
    durationMs: 3000,
    scenarioLabel: "success-slow",
  });
};
