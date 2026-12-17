import type { ObjectId } from "mongodb";
import type { ModelRunModel, ModelRunOutput } from "../../../../modules/model-run/model-run";

export const QUICK_COMPARE_JOB = "quick_compare";

/** One active job per match. */
export function quickCompareActiveKey(trialId: ObjectId | string): string {
  return `quick_compare:${trialId.toString()}`;
}

/** What a worker needs to run one match: a snapshot taken when the run was queued. */
export interface QuickCompareJobPayload {
  organizationId: string;
  trialId: string;
  /** The match's `currentRunId` when queued. Updates for an older run are dropped. */
  runId: string;
  prompt: string;
  context?: string;
  models: ModelRunModel[];
  /** Case files sent with the prompt to every model (images or PDF pages). */
  attachmentFileIds?: string[];
  /** Set for a mock run: the scenario to play. Absent: call the providers. */
  mockScenario?: string;
}

/** Progress or a result for one run. `progress` is 0 to 1. */
export interface QuickCompareRunUpdate {
  status: "running" | "completed" | "failed" | "cancelled";
  progress?: number;
  outputs?: ModelRunOutput[];
  errorMessage?: string;
}
