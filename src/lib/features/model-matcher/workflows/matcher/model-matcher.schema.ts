import type { ObjectId } from "mongodb";
import type { RunModelRunner } from "../../../../modules/platform-models/run-model";
import type { ProviderUsage } from "../../../../provider-usage";
import type { ExecutionStatus } from "../../../../modules/cross-service-contracts/execution-status-update";
import type {
  NamedPlanningScenario,
  ProjectedCost,
} from "../../../finops/workflows/portfolio/cost-projection.schema";
import {
  isLiveRunCategory,
  LIVE_RUN_CATEGORY_IDS,
  type LiveRunCategoryId,
} from "./live-run-categories";

export { isLiveRunCategory, LIVE_RUN_CATEGORY_IDS, type LiveRunCategoryId };

export const MODEL_MATCHERS_COLLECTION = "modelMatchers";

/** Hard cap for an explicit model selection on one match. */
export const MODEL_MATCHER_MAX_MODELS = 25;

export type ModelMatcherStatus = ExecutionStatus;

export interface ModelMatcherProgress {
  completed: number;
  total: number;
}

export interface ModelMatcherSnapshotModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  rank: number;
  finalScore: number;
}

export interface ModelMatcherOutput {
  inferenceId: string;
  text?: string;
  assets?: Array<{
    kind: "image" | "audio" | "video";
    url: string;
    mimeType?: string;
    alt?: string;
    posterUrl?: string;
  }>;
  latencyMs?: number;
  tokenCount?: number;
  inputTokenCount?: number;
  outputTokenCount?: number;
  /** Metrics returned by the provider with the completion. */
  usage?: ProviderUsage;
  observedTestRunCostUsd?: number;
  costProjection?: ProjectedCost;
  tokenCostAssumption?: string;
  error?: string;
}

export type ModelMatcherJudgmentPreference =
  | "left"
  | "right"
  | "tie"
  | "both_poor";

export type ModelMatcherJudgmentRater = "user" | "llm_judge";

export interface ModelMatcherJudgmentStars {
  left?: 1 | 2 | 3 | 4 | 5;
  right?: 1 | 2 | 3 | 4 | 5;
}

export interface ModelMatcherJudgment {
  id: string;
  leftInferenceId: string;
  rightInferenceId: string;
  preference: ModelMatcherJudgmentPreference;
  stars?: ModelMatcherJudgmentStars;
  rater: ModelMatcherJudgmentRater;
  createdAt: Date;
  createdBy?: ObjectId;
}

/** One finished attempt. The document's own models and outputs are the latest run. */
export interface ModelMatcherRun {
  id: string;
  prompt: string;
  models: ModelMatcherSnapshotModel[];
  outputs: ModelMatcherOutput[];
  status: "completed" | "failed" | "cancelled";
  runner?: RunModelRunner;
  errorMessage?: string;
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
}

export interface ModelMatcherDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId | null;
  projectId?: ObjectId;
  presetId: ObjectId;
  createdBy: ObjectId;
  categoryId: string;
  providerSlugs?: string[];
  name?: string;
  prompt: string;
  context?: string;
  promptTemplateId?: ObjectId;
  promptTemplateEdited?: boolean;
  /** Id of the latest run. Finished runs keep their own id in `runs`. */
  currentRunId?: string;
  /** Finished runs, oldest first. The latest run lives on the document itself. */
  runs?: ModelMatcherRun[];
  models: ModelMatcherSnapshotModel[];
  /** mock when a mock scenario was sent. Otherwise the request was sent as live. */
  runner?: RunModelRunner;
  outputs: ModelMatcherOutput[];
  planningScenario?: NamedPlanningScenario;
  /** Pairwise preference votes for the latest run. */
  judgments?: ModelMatcherJudgment[];
  status: ModelMatcherStatus;
  /** Set while the match is hidden from the active workspace list. */
  archivedAt?: Date;
  progress: ModelMatcherProgress;
  winnerInferenceId?: string;
  /** Run that produced the winner. Omitted on older matches means the latest run. */
  winnerRunId?: string;
  winnerModelId?: string;
  creditsEstimated: number;
  creditsCharged: number;
  /** Upstream connection used for each model when this match was dispatched. */
  billingRoutes?: Array<{
    inferenceId: string;
    billingProvider: string;
    connectionId?: string;
  }>;
  /** Member who started the latest run. */
  spendActorId?: ObjectId;
  executionJobId?: string;
  errorMessage?: string;
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface RerunModelMatcherInput {
  prompt: string;
  /** When set, the next run uses these models. Omitted reruns keep the current models. */
  inferenceIds?: string[];
  /** Test-only execution-plane scenario. Omitted runs use the live or default path. */
  mockScenario?: string;
}

export interface CreateModelMatcherInput {
  presetId: string;
  teamId?: string | null;
  projectId?: string;
  categoryId: string;
  providerSlugs?: string[];
  topN?: number;
  /** When set, run these inference models instead of the category top N. */
  inferenceIds?: string[];
  name?: string;
  prompt: string;
  context?: string;
  promptTemplateId?: string;
  mockScenario?: string;
  workloadProfile?: { scenario?: "low" | "base" | "high" };
  inlineScenario?: { name: string; scenario: NamedPlanningScenario["scenario"] };
}

export type ModelMatcherShortlistStatus = "appended" | "winner_recorded" | "unresolved";

export interface SetModelMatcherWinnerInput {
  inferenceId: string;
  /** Finished run to take the winner from. Omitted means the latest run. */
  runId?: string;
  evaluationId?: string;
}

export interface AddModelMatcherJudgmentInput {
  leftInferenceId: string;
  rightInferenceId: string;
  preference: ModelMatcherJudgmentPreference;
  stars?: ModelMatcherJudgmentStars;
  /** Defaults to user. llm_judge stores judge votes alongside human ones. */
  rater?: ModelMatcherJudgmentRater;
}

export class ModelMatcherNotFoundError extends Error {
  constructor(id: string) {
    super(`Trial "${id}" not found`);
    this.name = "ModelMatcherNotFoundError";
  }
}

export class ModelMatcherInvalidStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModelMatcherInvalidStateError";
  }
}

export class ModelMatcherFeatureDisabledError extends Error {
  constructor() {
    super("Model Matcher is not enabled for this organization");
    this.name = "ModelMatcherFeatureDisabledError";
  }
}

export class ModelMatcherLiveCategoryUnsupportedError extends Error {
  constructor(categoryId: string) {
    super(
      `Live Model Matcher runs are not supported for category "${categoryId}". Ranking/preview still works.`,
    );
    this.name = "ModelMatcherLiveCategoryUnsupportedError";
  }
}

export const MODEL_MATCHER_TERMINAL_STATUSES: readonly ModelMatcherStatus[] = [
  "completed",
  "failed",
  "cancelled",
];

export const MODEL_MATCHER_ACTIVE_STATUSES: readonly ModelMatcherStatus[] = ["queued", "running"];
