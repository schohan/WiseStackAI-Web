import type { ObjectId } from "mongodb";
import type { ExecutionStatus } from "../cross-service-contracts/execution-status-update";
import {
  isLiveRunCategory,
  LIVE_RUN_CATEGORY_IDS,
  type LiveRunCategoryId,
} from "./live-run-categories";

export { isLiveRunCategory, LIVE_RUN_CATEGORY_IDS, type LiveRunCategoryId };

export const MODEL_TRIALS_COLLECTION = "modelTrials";

export type ModelTrialStatus = ExecutionStatus;

export interface ModelTrialProgress {
  completed: number;
  total: number;
}

export interface ModelTrialSnapshotModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  rank: number;
  finalScore: number;
}

export interface ModelTrialOutput {
  inferenceId: string;
  text?: string;
  latencyMs?: number;
  tokenCount?: number;
  error?: string;
}

export interface ModelTrialDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId | null;
  projectId?: ObjectId;
  presetId: ObjectId;
  createdBy: ObjectId;
  categoryId: string;
  providerSlugs?: string[];
  prompt: string;
  context?: string;
  models: ModelTrialSnapshotModel[];
  outputs: ModelTrialOutput[];
  status: ModelTrialStatus;
  progress: ModelTrialProgress;
  winnerInferenceId?: string;
  winnerModelId?: string;
  creditsEstimated: number;
  creditsCharged: number;
  executionJobId?: string;
  errorMessage?: string;
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateModelTrialInput {
  presetId: string;
  teamId?: string | null;
  projectId?: string;
  categoryId: string;
  providerSlugs?: string[];
  topN?: number;
  prompt: string;
  context?: string;
  mockScenario?: string;
}

export type TrialShortlistStatus = "appended" | "winner_recorded" | "unresolved";

export interface SetTrialWinnerInput {
  inferenceId: string;
  evaluationId?: string;
}

export class TrialNotFoundError extends Error {
  constructor(id: string) {
    super(`Trial "${id}" not found`);
    this.name = "TrialNotFoundError";
  }
}

export class TrialInvalidStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrialInvalidStateError";
  }
}

export class TrialFeatureDisabledError extends Error {
  constructor() {
    super("Model trials are not enabled for this organization");
    this.name = "TrialFeatureDisabledError";
  }
}

export class TrialLiveCategoryUnsupportedError extends Error {
  constructor(categoryId: string) {
    super(
      `Live trial runs are not supported for category "${categoryId}". Ranking/preview still works.`,
    );
    this.name = "TrialLiveCategoryUnsupportedError";
  }
}

export const TRIAL_TERMINAL_STATUSES: readonly ModelTrialStatus[] = [
  "completed",
  "failed",
  "cancelled",
];

export const TRIAL_ACTIVE_STATUSES: readonly ModelTrialStatus[] = ["queued", "running"];
