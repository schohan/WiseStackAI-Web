import { ObjectId, type Db } from "mongodb";
import type { JobHandler } from "../../../../modules/job-queue/job-worker";
import { createLiveCaller } from "../../../../modules/model-run/live-caller";
import { createMockCaller, isFailRunScenario } from "../../../../modules/model-run/mock-caller";
import { runModels } from "../../../../modules/model-run/model-run";
import { DRIFT_SIMILARITY_USE_CASE, resolvePlatformModel } from "../../../../modules/platform-models/platform-models";
import { workflowLog } from "../../../../shared/workflow-log";
import {
  createLiveModelClient,
  createMockModelClient,
  type BenchmarkModel,
} from "../../../benchmarks/workflows/runtime/model-client";
import { cosine } from "../../../benchmarks/workflows/runtime/retrieval-scoring";
import { CaseFileService } from "../../../golden-datasets/workflows/case-files/case-files";
import type { PromptCheckJobPayload } from "./prompt-watch.schema";
import { PromptWatchService } from "./prompt-watch.service";

/**
 * One drift check on a model choice: the chosen model answers the comparison's prompt again, and
 * the platform's similarity model compares that answer with the baseline.
 */
export function promptCheckJobHandler(db: Db): JobHandler<PromptCheckJobPayload> {
  const service = (payload: PromptCheckJobPayload) => new PromptWatchService(db, new ObjectId(payload.organizationId));

  return {
    async run({ payload, signal }) {
      const log = workflowLog("drift_prompt_check", { step: "job.run", orgId: payload.organizationId, checkId: payload.checkId });
      const watchId = new ObjectId(payload.watchId);
      const watch = await service(payload).markRunning(watchId, payload.checkId);
      // Turned off, or a newer check took over: nothing to do.
      if (!watch) return;
      if (payload.mockScenario && isFailRunScenario(payload.mockScenario)) throw new Error("Mock drift check failed");

      const files = new CaseFileService(db, new ObjectId(payload.organizationId));
      const attachments = await Promise.all((watch.attachmentFileIds ?? []).map(async (fileId) => {
        const file = await files.read(fileId);
        if (!file) throw new Error("An attached file is no longer kept, so the prompt can't be sent as it was.");
        return { type: "image_url", image_url: { url: `data:${file.mimeType};base64,${file.data.toString("base64")}` } };
      }));
      const caller = payload.mockScenario ? createMockCaller(payload.mockScenario) : createLiveCaller(db);
      const [output] = await runModels(
        {
          prompt: watch.prompt,
          ...(watch.context ? { context: watch.context } : {}),
          models: [watch.model],
          ...(attachments.length > 0 ? { attachments } : {}),
        },
        caller,
        { signal },
      );
      if (!output?.text?.trim()) throw new Error(output?.error ?? `${watch.model.displayName} returned no answer`);

      const similarityModel = await resolvePlatformModel(db, DRIFT_SIMILARITY_USE_CASE, watch.organizationId);
      if (!similarityModel.inferenceId) {
        throw new Error("No similarity model is set. A superadmin can pick one under Platform models.");
      }
      const embedder: BenchmarkModel = {
        modelId: similarityModel.inferenceId,
        displayName: similarityModel.displayName ?? similarityModel.inferenceId,
        inferenceId: similarityModel.inferenceId,
        providerSlug: similarityModel.providerSlug ?? undefined,
      };
      const client = payload.mockScenario ? createMockModelClient(payload.checkId) : createLiveModelClient(db);
      const cached = watch.baseline.embeddingModel === embedder.inferenceId ? watch.baseline.embedding : undefined;
      const texts = cached ? [output.text] : [watch.baseline.text, output.text];
      const { vectors } = await client.embed({ model: embedder, texts, signal });
      const baselineVector = cached ?? vectors[0];
      const latestVector = vectors[vectors.length - 1];
      if (!baselineVector || !latestVector) throw new Error(`${embedder.displayName} returned no embeddings`);
      const similarity = cosine(baselineVector, latestVector);

      await service(payload).recordResult(watchId, payload.checkId, {
        text: output.text,
        similarity,
        embeddingModel: embedder.inferenceId!,
        ...(cached ? {} : { baselineEmbedding: baselineVector }),
      });
      log.info({ similarity, threshold: watch.similarityThreshold }, "Drift check complete");
    },

    async onEnd(job, _outcome, error) {
      await service(job.payload).failCheck(
        new ObjectId(job.payload.watchId),
        job.payload.checkId,
        error ?? "The check was cancelled",
      );
    },
  };
}
