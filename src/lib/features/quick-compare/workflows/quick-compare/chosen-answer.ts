import type { QuickCompareDocument } from "./quick-compare.schema";

/** What the chosen model answered, when it answered the prompt the comparison shows now. */
export function chosenAnswer(
  match: Pick<QuickCompareDocument, "winnerInferenceId" | "winnerRunId" | "runs" | "prompt" | "outputs" | "models">,
): { answer?: { text: string; modelName: string } } {
  if (!match.winnerInferenceId) return {};
  const earlier = match.runs?.find((run) => run.id === match.winnerRunId);
  if (earlier && earlier.prompt !== match.prompt) return {};
  const { outputs, models } = earlier ?? match;
  const output = outputs.find((item) => item.inferenceId === match.winnerInferenceId);
  if (!output?.text?.trim() || output.error) return {};
  const model = models.find((item) => item.inferenceId === match.winnerInferenceId);
  return { answer: { text: output.text, modelName: model?.displayName ?? match.winnerInferenceId } };
}
