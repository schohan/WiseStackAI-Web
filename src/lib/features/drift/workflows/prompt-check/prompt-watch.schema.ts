import type { ObjectId } from "mongodb";
import type { RunFrequency } from "../../../../run-frequency";

/** Drift watches on a comparison's model choice: the chosen model is re-asked the same prompt. */
export const DRIFT_PROMPT_WATCHES_COLLECTION = "driftPromptWatches";

export const DRIFT_PROMPT_CHECK_JOB = "drift_prompt_check";

/** Cosine similarity below which a re-run answer counts as changed. */
export const DEFAULT_SIMILARITY_THRESHOLD = 0.85;
export const MIN_SIMILARITY_THRESHOLD = 0.5;
export const MAX_SIMILARITY_THRESHOLD = 0.99;

export type PromptCheckStatus = "queued" | "running" | "same" | "changed" | "failed" | "skipped";

export interface PromptWatchModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
}

/** The answer later checks are compared with. */
export interface PromptWatchBaseline {
  text: string;
  capturedAt: Date;
  /** Where it came from: the comparison's chosen output, or a check a member accepted. */
  source: "comparison" | "check";
  /** Cached so each check embeds only the new answer. Kept with the model that made it. */
  embedding?: number[];
  embeddingModel?: string;
}

export interface PromptCheck {
  id: string;
  status: PromptCheckStatus;
  trigger: "manual" | "scheduled";
  queuedAt: Date;
  finishedAt?: Date;
  jobId?: ObjectId;
  creditsCharged: number;
  /** The re-run answer. */
  text?: string;
  similarity?: number;
  embeddingModel?: string;
  errorMessage?: string;
  alertId?: ObjectId;
  /** Set once a failed check's credits are given back. */
  refunded?: boolean;
  /** When this check's answer was accepted as the baseline. The check itself stays as it ran. */
  acceptedAt?: Date;
}

/** A new registry model a watch reported. */
export interface FoundNewModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  /** Input plus output price per 1K tokens, when the registry has one. */
  price: number | null;
  /** The chosen model's price when it was found, for the comparison shown next to it. */
  chosenPrice: number | null;
  foundAt: Date;
}

/** The new model watch of a model choice: free, alert only. */
export interface NewModelWatch {
  enabled: boolean;
  /** Models added to the registry after this count as new. Reset each time it is turned on. */
  since: Date;
  lastScanAt?: Date;
  /** Every model reported for this watch, so each is reported once. */
  reportedIds: string[];
  /** Reported models the member has not compared or dismissed yet, newest first. */
  found: FoundNewModel[];
}

export interface PromptWatchDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  projectId: ObjectId;
  teamId?: ObjectId | null;
  quickCompareId: ObjectId;
  /** The model choice's name when the watch was turned on or last re-based. */
  choiceName: string;
  model: PromptWatchModel;
  prompt: string;
  context?: string;
  attachmentFileIds?: string[];
  baseline: PromptWatchBaseline;
  similarityThreshold: number;
  /** The answer check (re-asks the chosen model). The new model watch has its own switch. */
  enabled: boolean;
  /**
   * How often the answer check runs, as chosen; the run limits can hold it back. Absent or null
   * follows the organization's drift schedule.
   */
  frequency?: RunFrequency | null;
  /** When a scheduled check was last due and taken, whatever came of it. Kept while the watch is off. */
  lastScheduledAt?: Date;
  lastCheck?: PromptCheck;
  newModels?: NewModelWatch;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface PromptCheckJobPayload {
  organizationId: string;
  watchId: string;
  checkId: string;
  /** Set for a mock run: the scenario to play. Absent: call the provider. */
  mockScenario?: string;
}

/** One active check per watch. */
export function promptCheckActiveKey(watchId: ObjectId | string): string {
  return `drift_prompt_check:${watchId.toString()}`;
}

export class PromptWatchError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_FOUND" | "VALIDATION_ERROR" | "FASTER_THAN_LIMIT" | "CONFLICT" | "FEATURE_DISABLED" = "VALIDATION_ERROR",
  ) {
    super(message);
    this.name = "PromptWatchError";
  }
}
