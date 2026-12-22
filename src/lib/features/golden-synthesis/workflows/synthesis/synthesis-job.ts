import { ObjectId, type Db } from "mongodb";
import type { JobHandler } from "../../../../modules/job-queue/job-worker";
import { chatCompletion, type FetchLike } from "../../../../modules/inference/chat-completion";
import type { LlmRoute } from "../../../../modules/inference/llm-routing";
import { resolveModelRoute } from "../../../../modules/model-run/live-caller";
import { workflowLog } from "../../../../shared/workflow-log";
import { GoldenSynthesisService } from "./golden-synthesis.service";
import type { GoldenSynthesisJobPayload } from "./synthesis-job.schema";
import { SynthesisError, runSynthesis, type Complete } from "./synthesis-runner";

/** Runs one golden synthesis job and records its drafts on the synthesis job. */
export function goldenSynthesisJobHandler(db: Db, fetchFn?: FetchLike): JobHandler<GoldenSynthesisJobPayload> {
  const service = (payload: GoldenSynthesisJobPayload) =>
    new GoldenSynthesisService(db, new ObjectId(payload.organizationId));

  return {
    async run({ payload, signal }) {
      const synthesis = service(payload);
      const jobId = new ObjectId(payload.synthesisJobId);
      const job = await synthesis.loadForRun(jobId);
      // Cancelled, or already finished by an earlier attempt, which may have stopped before saving.
      if (!job) {
        await synthesis.savePrefilled(jobId);
        return;
      }
      const log = workflowLog("synthesis", { step: "job.run", orgId: payload.organizationId, synthesisJobId: payload.synthesisJobId });
      log.info({ mode: job.mode, mock: payload.mock }, "synthesis started");

      let complete: Complete | undefined;
      if (!payload.mock) {
        const inferenceId = job.model?.requestedInferenceId?.trim();
        if (!inferenceId) throw new SynthesisError("model_required");
        const slash = inferenceId.indexOf("/");
        const providerSlug = slash > 0 ? inferenceId.slice(0, slash) : inferenceId;
        let route: Promise<LlmRoute> | undefined;
        complete = async (prompt, options) => {
          route ??= resolveModelRoute(db, { inferenceId, providerSlug });
          const result = await chatCompletion({ route: await route, prompt, ...options }, fetchFn);
          return result.text;
        };
      }

      const result = await runSynthesis(job, await synthesis.sourceDocuments(job), {
        ...(complete ? { complete } : {}),
        readDocument: (document) => synthesis.readSourceDocument(document.id),
        onProgress: (status, progress) => synthesis.recordProgress(jobId, status, progress),
        signal,
      });
      await synthesis.recordResult(jobId, result);
      log.info("synthesis ready for review");
      // Image records are checked on their dataset's review screen, so they are added right away.
      await synthesis.savePrefilled(jobId);
    },

    async onEnd(job, outcome, error) {
      const jobId = new ObjectId(job.payload.synthesisJobId);
      if (outcome === "cancelled") await service(job.payload).recordCancelled(jobId);
      else await service(job.payload).recordFailure(jobId, error);
    },
  };
}
