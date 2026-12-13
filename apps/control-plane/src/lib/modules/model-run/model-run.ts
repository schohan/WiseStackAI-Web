/**
 * Sends one prompt to several models and collects one output per model. Quick Compare and
 * Quick Prompt both run on this. A model that fails gives an output with `error`; it doesn't
 * stop the others.
 */
import type { GeneratedAsset } from "../../generated-output";
import type { ProviderUsage } from "../../provider-usage";
import {
  PROVIDER_ACCOUNT_LIMIT_MESSAGE,
  isProviderAccountLimitFailure,
} from "../../shared/provider-account-failure";
import { ChatError, type ContentPart } from "../inference/chat-completion";

export const MODEL_RUN_CONCURRENCY = 4;
export const MODEL_RUN_MAX_ATTEMPTS = 3;

export interface ModelRunModel {
  inferenceId: string;
  displayName?: string;
  providerSlug: string;
  /** Ask the model for these outputs, for example `["image"]`. Text when empty. */
  outputModalities?: string[];
  /** OpenRouter hosts the org allows for this model. */
  hostingOnly?: string[];
}

export interface ModelRunSpec {
  prompt: string;
  context?: string;
  models: ModelRunModel[];
  /** Content parts sent with the prompt to every model, for example an attached image. */
  attachments?: ContentPart[];
}

export interface ModelRunOutput {
  inferenceId: string;
  text?: string;
  assets?: GeneratedAsset[];
  latencyMs?: number;
  tokenCount?: number;
  usage?: ProviderUsage;
  error?: string;
}

/** Calls one model once. Throws `ChatError` for a provider failure. */
export type ModelCaller = (
  model: ModelRunModel,
  index: number,
  spec: ModelRunSpec,
  signal: AbortSignal,
) => Promise<ModelRunOutput>;

export interface RunModelsOptions {
  signal: AbortSignal;
  /** Called after each model finishes, with how many have finished. */
  onProgress?: (finished: number, total: number) => Promise<void> | void;
  concurrency?: number;
  maxAttempts?: number;
}

/** Runs every model, at most `concurrency` at once. Throws only when `signal` aborts. */
export async function runModels(
  spec: ModelRunSpec,
  call: ModelCaller,
  options: RunModelsOptions,
): Promise<ModelRunOutput[]> {
  const { signal, onProgress } = options;
  const total = spec.models.length;
  const outputs: ModelRunOutput[] = new Array(total);
  let next = 0;
  let finished = 0;

  const lane = async () => {
    while (next < total) {
      signal.throwIfAborted();
      const index = next++;
      const model = spec.models[index]!;
      outputs[index] = await callWithRetries(model, index, spec, call, signal, options.maxAttempts ?? MODEL_RUN_MAX_ATTEMPTS);
      finished += 1;
      await onProgress?.(finished, total);
    }
  };
  const lanes = Math.max(1, Math.min(options.concurrency ?? MODEL_RUN_CONCURRENCY, total));
  await Promise.all(Array.from({ length: lanes }, lane));
  signal.throwIfAborted();
  return outputs;
}

async function callWithRetries(
  model: ModelRunModel,
  index: number,
  spec: ModelRunSpec,
  call: ModelCaller,
  signal: AbortSignal,
  maxAttempts: number,
): Promise<ModelRunOutput> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await call(model, index, spec, signal);
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      if (error instanceof ChatError && error.retryable && attempt < maxAttempts) continue;
      const message = error instanceof Error && error.message ? error.message : "Model request failed";
      return { inferenceId: model.inferenceId, error: message };
    }
  }
}

function produced(output: ModelRunOutput): boolean {
  return Boolean(output.text?.trim()) || Boolean(output.assets?.length);
}

export interface ModelRunSummary {
  /** `failed` only when no model produced anything. */
  status: "completed" | "failed";
  errorMessage?: string;
  /** Outputs as customers see them: our own provider-account errors are reworded. */
  outputs: ModelRunOutput[];
}

export function summarizeModelRun(outputs: ModelRunOutput[]): ModelRunSummary {
  const published = outputs.map((output) =>
    output.error && isProviderAccountLimitFailure(output.error)
      ? { ...output, error: PROVIDER_ACCOUNT_LIMIT_MESSAGE }
      : output,
  );
  const failed = outputs.filter((output) => output.error || !produced(output));
  if (failed.length === 0) return { status: "completed", outputs: published };
  const status = failed.length === outputs.length ? "failed" : "completed";
  // When every model failed because of our provider account, say that instead of a count,
  // so the page doesn't look like a generic crash.
  const allAccount = status === "failed" && failed.every((output) => isProviderAccountLimitFailure(output.error));
  return {
    status,
    errorMessage: allAccount ? PROVIDER_ACCOUNT_LIMIT_MESSAGE : `${failed.length} of ${outputs.length} models failed`,
    outputs: published,
  };
}

/** Provider errors for a log line, with long hex tokens redacted. */
export function modelFailureDetails(outputs: ModelRunOutput[]): Array<{ inferenceId: string; error: string }> {
  return outputs
    .filter((output) => output.error || !produced(output))
    .map((output) => ({
      inferenceId: output.inferenceId,
      error: (output.error ?? "empty response").replace(/[0-9a-fA-F]{32,}/g, "[redacted]").slice(0, 500),
    }));
}
