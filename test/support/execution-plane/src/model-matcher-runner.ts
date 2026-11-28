import type { ModelMatcherRunRequest } from "@contracts";
import type { ModelMatcherRunOutput } from "@contracts";
import type { Logger } from "./logger";
import { mediaKinds, mockAssets } from "./mock-media";
import { failedModelsMessage } from "./model-matcher-live-runner";
import type { TrialJobRegistry } from "./model-matcher-job-registry";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function estimateTokens(text: string): number {
  return Math.max(1, Math.round(text.length / 4));
}

function mediaPhrase(kinds: string[]): string {
  if (kinds.length === 1) return kinds[0] ?? "media";
  if (kinds.length === 2) return `${kinds[0]} and ${kinds[1]}`;
  return `${kinds.slice(0, -1).join(", ")}, and ${kinds[kinds.length - 1]}`;
}

function mockSuccessOutput(
  model: ModelMatcherRunRequest["models"][number],
  prompt: string,
  promptExcerpt: string,
  index: number,
): ModelMatcherRunOutput {
  const kinds = mediaKinds(model.output_modalities);
  const assets = mockAssets(kinds, prompt);
  const wantsText = !model.output_modalities?.length || model.output_modalities.includes("text") || kinds.length === 0;
  const text = wantsText
    ? `Mock output from ${model.inference_id}: ${promptExcerpt}`
    : `Mock ${mediaPhrase(kinds)} from ${model.inference_id}: ${promptExcerpt}`;
  return {
    inference_id: model.inference_id,
    text,
    ...(assets.length > 0 ? { assets } : {}),
    latency_ms: 40 + index * 5,
    ...mockUsage(prompt, text),
  };
}

function mockUsage(prompt: string, text: string) {
  const promptTokens = estimateTokens(prompt);
  const completionTokens = estimateTokens(text);
  const totalTokens = promptTokens + completionTokens;
  return {
    token_count: totalTokens,
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: totalTokens,
    },
  };
}

export async function runMockTrial(input: {
  payload: ModelMatcherRunRequest;
  registry: TrialJobRegistry;
  abortSignal: AbortSignal;
  logger: Logger;
  scenarioName: string;
}): Promise<void> {
  const { payload, registry, abortSignal, logger, scenarioName } = input;
  const jobId = payload.job_id;
  const models = payload.models;

  if (scenarioName === "fail-run") {
    registry.setStatus(jobId, "running", { progress: 0.2, message: "Starting trial" });
    await sleep(40);
    registry.setStatus(jobId, "failed", {
      progress: 1,
      completedAt: Date.now(),
      errorMessage: "Mock trial failed",
    });
    return;
  }

  registry.setStatus(jobId, "running", { progress: 0, message: "Running models" });

  const outputs: ModelMatcherRunOutput[] = [];
  const step = models.length > 0 ? 1 / models.length : 1;
  const perModelMs = scenarioName === "success-fast" ? 20 : 80;
  const promptExcerpt = payload.prompt.slice(0, 120);

  for (let i = 0; i < models.length; i++) {
    if (abortSignal.aborted) {
      registry.setStatus(jobId, "cancelled", { completedAt: Date.now() });
      return;
    }
    const model = models[i];
    await sleep(perModelMs);

    if (scenarioName === "all-fail" || (scenarioName === "partial-fail" && i > 0)) {
      outputs.push({
        inference_id: model.inference_id,
        error: "Mock model failure",
      });
    } else {
      outputs.push(mockSuccessOutput(model, payload.prompt, promptExcerpt, i));
    }
    registry.setStatus(jobId, "running", {
      progress: Math.min(1, (i + 1) * step),
      message: `Completed ${i + 1}/${models.length}`,
    });
  }

  if (abortSignal.aborted) {
    registry.setStatus(jobId, "cancelled", { completedAt: Date.now() });
    return;
  }

  const failed = outputs.filter((row) => Boolean(row.error) || !row.text).length;
  const succeeded = models.length - failed;

  if (succeeded === 0) {
    registry.setStatus(jobId, "failed", {
      progress: 1,
      completedAt: Date.now(),
      outputs,
      errorMessage: failedModelsMessage(failed, models.length),
      message: "Trial failed",
    });
    logger.info({ jobId, models: models.length }, "mock trial failed");
    return;
  }

  registry.setStatus(jobId, "completed", {
    progress: 1,
    completedAt: Date.now(),
    outputs,
    errorMessage: failed > 0 ? failedModelsMessage(failed, models.length) : undefined,
    message: "Trial complete",
  });
  logger.info({ jobId, models: models.length }, "mock trial complete");
}
