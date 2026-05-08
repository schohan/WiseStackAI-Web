import type { EvaluationResult, ExecutionStatusUpdate } from "@contracts";
import type { ScenarioRunner } from "./types";

/**
 * Default scenario. Posts running → completed with deterministic mock metrics.
 * Aborts cleanly on cancel (emits a final cancelled status).
 */
export const successFast: ScenarioRunner = async (ctx) => {
  const { request, callback, abortSignal, clock, logger } = ctx;

  try {
    // Phase 1: running
    const running: ExecutionStatusUpdate = {
      run_id: request.run_id,
      status: "running",
      progress: 0,
      message: "execution started",
      timestamp: new Date(clock.now()).toISOString(),
    };
    await callback.postStatus(request.run_id, running);

    // Simulate a brief execution window so the UI has time to observe the
    // intermediate state. Tunable per scenario; success-fast is ~150ms.
    await clock.sleep(150, abortSignal);

    // Phase 2: completed
    const completed: ExecutionStatusUpdate = {
      run_id: request.run_id,
      status: "completed",
      progress: 1,
      message: "execution finished",
      timestamp: new Date(clock.now()).toISOString(),
    };
    await callback.postStatus(request.run_id, completed);

    // Final result envelope.
    const result: EvaluationResult = {
      run_id: request.run_id,
      status: "completed",
      metrics: {
        tool_accuracy: 0.92,
        completion_rate: 0.98,
        task_success_rate: 0.87,
      },
      summary: {
        modelResults: [
          {
            modelId: request.agent_config.model_id,
            scores: {
              tool_accuracy: 0.92,
              completion_rate: 0.98,
              task_success_rate: 0.87,
            },
            rank: 1,
          },
        ],
      },
    };
    await callback.postResult(request.run_id, result);
    logger.info({ runId: request.run_id }, "success-fast scenario complete");
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      const cancelled: ExecutionStatusUpdate = {
        run_id: request.run_id,
        status: "cancelled",
        message: "scenario aborted",
        timestamp: new Date(clock.now()).toISOString(),
      };
      await callback.postStatus(request.run_id, cancelled);
      logger.info({ runId: request.run_id }, "success-fast aborted");
      return;
    }
    throw err;
  }
};
