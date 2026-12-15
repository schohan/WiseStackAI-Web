import { ChatError } from "../../../../modules/inference/chat-completion";
import { JudgeReplyError } from "./judge-metrics";
import { PromptRenderError } from "./prompt-render";

/** A unit's model call failed. `permanent` means another attempt would fail the same way. */
export class InferenceError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
    readonly status?: number,
  ) {
    super(message);
    this.name = "InferenceError";
  }
}

/** Errors the runtime retries or records per unit, as one type. Anything else is a bug and fails the run. */
export function asInferenceError(error: unknown): InferenceError | null {
  if (error instanceof InferenceError) return error;
  if (error instanceof ChatError) return new InferenceError(error.message, !error.retryable, error.status);
  if (error instanceof PromptRenderError) return new InferenceError(error.message, true);
  // A judge reply in the wrong shape may come right on another try.
  if (error instanceof JudgeReplyError) return new InferenceError(error.message, false);
  return null;
}
