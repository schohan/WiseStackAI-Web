import { mediaKinds, mockAssets } from "./mock-media";
import type { ModelCaller } from "./model-run";

/**
 * Mock scenarios for development, tests and examples. Nothing is called.
 * - `success-fast`: 20 ms per model. Any other name (default `success-realistic`): 80 ms.
 * - `partial-fail`: the first model succeeds, the rest fail. `all-fail`: every model fails.
 * - `fail-run`: the whole run fails before any model (checked by the job, see `isFailRunScenario`).
 * - `changed-output`: every model answers with different words, so a drift check sees a changed answer.
 */
export const DEFAULT_MOCK_SCENARIO = "success-realistic";

export function isFailRunScenario(scenario: string): boolean {
  return scenario === "fail-run";
}

export function createMockCaller(scenario: string): ModelCaller {
  const delayMs = scenario === "success-fast" ? 20 : 80;
  return async (model, index, spec, signal) => {
    await abortableDelay(delayMs, signal);
    if (scenario === "all-fail" || (scenario === "partial-fail" && index > 0)) {
      return { inferenceId: model.inferenceId, error: "Mock model failure" };
    }
    const kinds = mediaKinds(model.outputModalities);
    const excerpt = spec.prompt.slice(0, 120);
    const wantsText = kinds.length === 0 || model.outputModalities?.includes("text");
    const text = scenario === "changed-output"
      ? `A rewritten reply from ${model.inferenceId}; tone, wording and structure changed since the baseline was recorded.`
      : wantsText
      ? `Mock output from ${model.inferenceId}: ${excerpt}`
      : `Mock ${phrase(kinds)} from ${model.inferenceId}: ${excerpt}`;
    const promptTokens = Math.max(1, Math.round(spec.prompt.length / 4));
    const completionTokens = Math.max(1, Math.round(text.length / 4));
    const assets = mockAssets(kinds, spec.prompt);
    return {
      inferenceId: model.inferenceId,
      text,
      ...(assets.length > 0 ? { assets } : {}),
      latencyMs: 40 + index * 5,
      tokenCount: promptTokens + completionTokens,
      usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens },
    };
  };
}

function phrase(kinds: string[]): string {
  if (kinds.length <= 2) return kinds.join(" and ");
  return `${kinds.slice(0, -1).join(", ")}, and ${kinds.at(-1)}`;
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
