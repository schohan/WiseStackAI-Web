import { ObjectId, type Db } from "mongodb";
import type { JobHandler } from "../../../../modules/job-queue/job-worker";
import { createLiveCaller } from "../../../../modules/model-run/live-caller";
import { createMockCaller, isFailRunScenario } from "../../../../modules/model-run/mock-caller";
import {
  modelFailureDetails,
  runModels,
  summarizeModelRun,
  type ModelRunSpec,
} from "../../../../modules/model-run/model-run";
import { workflowLog } from "../../../../shared/workflow-log";
import { CaseFileService } from "../../../golden-datasets/workflows/case-files/case-files";
import type { QuickCompareJobPayload, QuickCompareRunUpdate } from "./quick-compare-job.schema";
import { QuickCompareService } from "./quick-compare.service";

/** Runs one Quick Compare match: every model gets the prompt, and the match records each result. */
export function quickCompareJobHandler(db: Db): JobHandler<QuickCompareJobPayload> {
  const record = (payload: QuickCompareJobPayload, update: QuickCompareRunUpdate) =>
    new QuickCompareService(db, new ObjectId(payload.organizationId), { viewerIsSuperadmin: true }).recordRunUpdate(
      new ObjectId(payload.trialId),
      payload.runId,
      update,
    );

  return {
    async run({ payload, signal }) {
      const log = workflowLog("quick_compare", {
        step: "job.run",
        orgId: payload.organizationId,
        comparisonId: payload.trialId,
        runId: payload.runId,
      });
      await record(payload, { status: "running", progress: 0 });
      if (payload.mockScenario && isFailRunScenario(payload.mockScenario)) {
        throw new Error("Mock Quick Compare failed");
      }

      const attachmentIds = payload.attachmentFileIds ?? [];
      const spec: ModelRunSpec = {
        prompt: payload.prompt,
        ...(payload.context ? { context: payload.context } : {}),
        models: payload.models,
        ...(attachmentIds.length > 0
          ? { attachments: await Promise.all(attachmentIds.map((id) => imagePart(db, payload.organizationId, id))) }
          : {}),
      };
      const caller = payload.mockScenario ? createMockCaller(payload.mockScenario) : createLiveCaller(db);
      const outputs = await runModels(spec, caller, {
        signal,
        onProgress: (finished, total) => record(payload, { status: "running", progress: finished / total }).then(() => undefined),
      });

      const summary = summarizeModelRun(outputs);
      const failures = modelFailureDetails(outputs);
      if (summary.status === "failed") log.error({ models: outputs.length, errors: failures }, "Quick Compare failed");
      else log.info({ models: outputs.length, failed: failures.length, ...(failures.length ? { errors: failures } : {}) }, "Quick Compare complete");
      await record(payload, {
        status: summary.status,
        progress: 1,
        outputs: summary.outputs,
        ...(summary.errorMessage ? { errorMessage: summary.errorMessage } : {}),
      });
    },

    async onEnd(job, outcome, error) {
      await record(job.payload, { status: outcome, ...(error ? { errorMessage: error } : {}) });
    },
  };
}

/** An attached file as an image part, read straight from storage. */
async function imagePart(db: Db, organizationId: string, fileId: string) {
  const file = await new CaseFileService(db, new ObjectId(organizationId)).read(fileId);
  if (!file) throw new Error("An attached file is no longer kept. Attach it again.");
  return { type: "image_url", image_url: { url: `data:${file.mimeType};base64,${file.data.toString("base64")}` } };
}
