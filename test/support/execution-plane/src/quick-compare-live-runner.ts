import type { QuickCompareRunOutput, QuickCompareRunRequest } from "@contracts";
import type { Logger } from "./logger";
import type { MockConfig } from "./config";
import {
  chatCompletion,
  OpenRouterChatError,
  type ChatCompletionInput,
  type ChatCompletionResult,
  type OpenRouterChatConfig,
} from "./openrouter-chat";
import type { TrialJobRegistry } from "./quick-compare-job-registry";

export const TRIAL_LIVE_CONCURRENCY = 4;

export type TrialChatFn = (
  input: ChatCompletionInput & {
    adapter?: string;
    apiKey?: string;
    apiBaseUrl?: string;
    providerSlug?: string;
  },
) => Promise<ChatCompletionResult>;

export function failedModelsMessage(failed: number, total: number): string {
  return `${failed} of ${total} models failed`;
}

export function openRouterChatConfigFromMock(config: MockConfig): OpenRouterChatConfig {
  return {
    apiKey: config.openRouterApiKey ?? "",
    chatUrl: config.openRouterChatUrl,
    httpReferer: config.openRouterHttpReferer,
    appTitle: config.openRouterAppTitle,
    timeoutMs: config.openRouterTimeoutMs,
    fetchFn: config.openRouterFetch,
  };
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
  signal: AbortSignal,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;

  async function worker(): Promise<void> {
    while (true) {
      if (signal.aborted) return;
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }

  const n = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}

export async function runLiveTrial(input: {
  payload: QuickCompareRunRequest;
  registry: TrialJobRegistry;
  abortSignal: AbortSignal;
  logger: Logger;
  chat: TrialChatFn;
  concurrency?: number;
}): Promise<void> {
  const { payload, registry, abortSignal, logger } = input;
  const jobId = payload.job_id;
  const models = payload.models;
  const total = models.length;
  const concurrency = input.concurrency ?? TRIAL_LIVE_CONCURRENCY;

  registry.setStatus(jobId, "running", { progress: 0, message: "Running models" });
  // The attached file is fetched once and sent to every model.
  const attachments = await Promise.all(
    (payload.attachments ?? []).map(async (file) => {
      const res = await fetch(file.url);
      if (!res.ok) throw new Error(`could not download ${file.name} (${res.status})`);
      const data = Buffer.from(await res.arrayBuffer()).toString("base64");
      return { name: file.name, mimeType: file.mime_type, dataUrl: `data:${file.mime_type};base64,${data}` };
    }),
  );

  let finished = 0;
  const outputs = await mapPool(
    models,
    concurrency,
    async (model): Promise<QuickCompareRunOutput> => {
      if (abortSignal.aborted) {
        return { inference_id: model.inference_id, error: "Cancelled" };
      }
      try {
        const result = await input.chat({
          model: model.inference_id,
          prompt: payload.prompt,
          context: payload.context,
          signal: abortSignal,
          ...(attachments.length ? { attachments } : {}),
          adapter: model.adapter,
          apiKey: model.api_key,
          apiBaseUrl: model.api_base_url,
          providerSlug: model.provider_slug,
        });
        return {
          inference_id: model.inference_id,
          text: result.text,
          latency_ms: result.latencyMs,
          token_count: result.tokenCount,
          ...(result.usage
            ? {
                usage: {
                  ...(result.usage.promptTokens != null
                    ? { prompt_tokens: result.usage.promptTokens }
                    : {}),
                  ...(result.usage.completionTokens != null
                    ? { completion_tokens: result.usage.completionTokens }
                    : {}),
                  ...(result.usage.totalTokens != null
                    ? { total_tokens: result.usage.totalTokens }
                    : {}),
                  ...(result.usage.cachedTokens != null
                    ? { cached_tokens: result.usage.cachedTokens }
                    : {}),
                  ...(result.usage.reasoningTokens != null
                    ? { reasoning_tokens: result.usage.reasoningTokens }
                    : {}),
                  ...(result.usage.costUsd != null ? { cost_usd: result.usage.costUsd } : {}),
                  ...(result.usage.finishReason ? { finish_reason: result.usage.finishReason } : {}),
                  ...(result.usage.nativeFinishReason
                    ? { native_finish_reason: result.usage.nativeFinishReason }
                    : {}),
                  ...(result.usage.generationId ? { generation_id: result.usage.generationId } : {}),
                  ...(result.usage.model ? { model: result.usage.model } : {}),
                  ...(result.usage.provider ? { provider: result.usage.provider } : {}),
                },
              }
            : {}),
        };
      } catch (err) {
        if (abortSignal.aborted) {
          return { inference_id: model.inference_id, error: "Cancelled" };
        }
        const message =
          err instanceof OpenRouterChatError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Model request failed";
        return { inference_id: model.inference_id, error: message };
      } finally {
        finished += 1;
        if (!abortSignal.aborted) {
          registry.setStatus(jobId, "running", {
            progress: Math.min(1, finished / total),
            message: `Completed ${finished}/${total}`,
          });
        }
      }
    },
    abortSignal,
  );

  if (abortSignal.aborted) {
    registry.setStatus(jobId, "cancelled", { completedAt: Date.now() });
    return;
  }

  const failed = outputs.filter((row) => Boolean(row.error) || !row.text).length;
  const succeeded = total - failed;

  if (succeeded === 0) {
    const errorMessage = failedModelsMessage(failed, total);
    registry.setStatus(jobId, "failed", {
      progress: 1,
      completedAt: Date.now(),
      outputs,
      errorMessage,
      message: "Trial failed",
    });
    logger.info({ jobId, failed, total }, "live trial failed");
    return;
  }

  const errorMessage = failed > 0 ? failedModelsMessage(failed, total) : undefined;
  registry.setStatus(jobId, "completed", {
    progress: 1,
    completedAt: Date.now(),
    outputs,
    errorMessage,
    message: "Trial complete",
  });
  logger.info({ jobId, models: total, failed }, "live trial complete");
}

export function createOpenRouterChatFn(config: MockConfig): TrialChatFn {
  const chatConfig = openRouterChatConfigFromMock(config);
  return (input) => chatCompletion(chatConfig, input);
}
