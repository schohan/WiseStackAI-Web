/** Admin ops label when a match finished with a mix of successful and failed models. */
export const QUICK_COMPARE_PARTIAL_STATUS = "completed(partial)";

const FAILED_MODELS_MESSAGE = /^(\d+) of (\d+) models failed$/;

export interface QuickCompareOpsStatusInput {
  status: string;
  modelCount: number;
  outputs: ReadonlyArray<{ error?: string | null; text?: string | null }>;
  errorMessage?: string | null;
}

function outputFailed(output: { error?: string | null; text?: string | null }): boolean {
  return Boolean(output.error?.trim()) || !output.text?.trim();
}

/**
 * A match is stored as `completed` when at least one model succeeds, including
 * when other models failed. Ops should not show that as a full success.
 */
export function quickCompareOpsStatus(input: QuickCompareOpsStatusInput): string {
  if (input.status !== "completed") return input.status;

  const failedOutputs = input.outputs.filter(outputFailed).length;
  const message = input.errorMessage?.trim().match(FAILED_MODELS_MESSAGE);
  const failedFromMessage = message ? Number(message[1]) : 0;
  const totalFromMessage = message ? Number(message[2]) : 0;
  const failed = Math.max(failedOutputs, failedFromMessage);
  const total = Math.max(input.modelCount, input.outputs.length, totalFromMessage);

  if (failed > 0 && failed < total) return QUICK_COMPARE_PARTIAL_STATUS;
  return input.status;
}
