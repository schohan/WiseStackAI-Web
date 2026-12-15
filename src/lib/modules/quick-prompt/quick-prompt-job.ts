import { ObjectId, type Db } from "mongodb";
import type { JobHandler } from "../job-queue/job-worker";
import { createLiveCaller } from "../model-run/live-caller";
import { createMockCaller, isFailRunScenario } from "../model-run/mock-caller";
import { runModels, summarizeModelRun } from "../model-run/model-run";
import type { QuickPromptJobPayload, QuickPromptRunUpdate } from "./quick-prompt-job.schema";
import { QuickPromptService } from "./quick-prompt.service";

/** Runs one prompt against one model and records the answer on the prompt run. */
export function quickPromptJobHandler(db: Db): JobHandler<QuickPromptJobPayload> {
  const record = (payload: QuickPromptJobPayload, update: QuickPromptRunUpdate) =>
    new QuickPromptService(db, new ObjectId(payload.organizationId)).recordRunUpdate(
      new ObjectId(payload.runId),
      update,
    );

  return {
    async run({ payload, signal }) {
      await record(payload, { status: "running" });
      if (payload.mockScenario && isFailRunScenario(payload.mockScenario)) {
        throw new Error("Mock prompt run failed");
      }
      const caller = payload.mockScenario ? createMockCaller(payload.mockScenario) : createLiveCaller(db);
      const outputs = await runModels({ prompt: payload.prompt, models: [payload.model] }, caller, { signal });
      const summary = summarizeModelRun(outputs);
      const output = summary.outputs[0];
      if (summary.status === "failed") {
        // No answer: the run fails and its credits come back, with the model's own reason.
        await record(payload, { status: "failed", errorMessage: output?.error ?? summary.errorMessage });
        return;
      }
      await record(payload, { status: "completed", ...(output ? { output } : {}) });
    },
    async onEnd(job, outcome, error) {
      await record(job.payload, { status: outcome, ...(error ? { errorMessage: error } : {}) });
    },
  };
}
