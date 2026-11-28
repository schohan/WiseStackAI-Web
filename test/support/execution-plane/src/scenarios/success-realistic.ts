import { randomJobDurationMs } from "./duration";
import { runSuccessScenario } from "./run-success";
import type { ScenarioRunner } from "./types";

/** Default scenario: completes after a random 2–10 minute run with progress updates. */
export const successRealistic: ScenarioRunner = async (ctx) => {
  const durationMs = randomJobDurationMs();
  ctx.logger.info(
    { runId: ctx.payload.run_id, durationMs, durationMin: (durationMs / 60_000).toFixed(1) },
    "success-realistic scheduled",
  );
  await runSuccessScenario({
    runId: ctx.payload.run_id,
    payload: ctx.payload,
    registry: ctx.registry,
    abortSignal: ctx.abortSignal,
    clock: ctx.clock,
    logger: ctx.logger,
    durationMs,
    scenarioLabel: "success-realistic",
  });
};
