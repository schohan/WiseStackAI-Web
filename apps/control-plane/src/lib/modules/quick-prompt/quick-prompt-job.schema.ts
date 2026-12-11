import type { ObjectId } from "mongodb";
import type { ModelRunModel, ModelRunOutput } from "../model-run/model-run";

export const QUICK_PROMPT_JOB = "quick_prompt";

export function quickPromptActiveKey(runId: ObjectId | string): string {
  return `quick_prompt:${runId.toString()}`;
}

export interface QuickPromptJobPayload {
  organizationId: string;
  runId: string;
  prompt: string;
  model: ModelRunModel;
  /** Set for a mock run. Absent: call the provider. */
  mockScenario?: string;
}

export interface QuickPromptRunUpdate {
  status: "running" | "completed" | "failed" | "cancelled";
  output?: ModelRunOutput;
  errorMessage?: string;
}
