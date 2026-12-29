import type { ObjectId } from "mongodb";
import type { RunModelRunner } from "../../../../modules/platform-models/run-model";
import type { ProviderUsage } from "../../../../provider-usage";
import type { MustHaves } from "../../../../must-haves";
import type { ExecutionStatus } from "../../../../shared/run-status";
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

export const QUICK_COMPARES_COLLECTION = "quickCompares";

/** Hard cap for an explicit model selection on one match. */
export const QUICK_COMPARE_MAX_MODELS = 25;

export type QuickCompareStatus = ExecutionStatus;

export interface QuickCompareProgress {
  completed: number;
  total: number;
}

export interface QuickCompareSnapshotModel {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  rank: number;
  finalScore: number;
}

export interface QuickCompareOutput {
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

export type QuickCompareJudgmentPreference =
  | "left"
  | "right"
  | "tie"
  | "both_poor";

export type QuickCompareJudgmentRater = "user" | "llm_judge";

export interface QuickCompareJudgmentStars {
  left?: 1 | 2 | 3 | 4 | 5;
  right?: 1 | 2 | 3 | 4 | 5;
}

export interface QuickCompareJudgment {
  id: string;
  leftInferenceId: string;
  rightInferenceId: string;
  preference: QuickCompareJudgmentPreference;
  stars?: QuickCompareJudgmentStars;
  rater: QuickCompareJudgmentRater;
  createdAt: Date;
  createdBy?: ObjectId;
}

/** An image or PDF page sent with the prompt (a case file). */
export interface QuickCompareAttachment {
  fileId: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

/** The model a member picked from a comparison, under a name they gave it. */
export interface QuickCompareChoice {
  name: string;
  note?: string;
  chosenBy?: ObjectId;
  chosenAt: Date;
}

/** An earlier choice, kept when the member chose again. */
export interface QuickCompareChoiceRecord extends QuickCompareChoice {
  inferenceId: string;
  runId?: string;
  modelId?: string;
  replacedAt: Date;
}

/** One finished attempt. The document's own models and outputs are the latest run. */
export interface QuickCompareRun {
  id: string;
  prompt: string;
  /** Files sent with this run's prompt. */
  attachments?: QuickCompareAttachment[];
  models: QuickCompareSnapshotModel[];
  outputs: QuickCompareOutput[];
  /** Votes cast on this run. Absent on runs finished before votes were kept. */
  judgments?: QuickCompareJudgment[];
  status: "completed" | "failed" | "cancelled";
  runner?: RunModelRunner;
  errorMessage?: string;
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
}

export interface QuickCompareDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId | null;
  projectId: ObjectId;
  createdBy: ObjectId;
  /** Benchmark scenario (`benchmarkScenarios.id`) this compare tests. Null means General: no task filter. */
  scenarioId?: string | null;
  categoryId: string;
  providerSlugs?: string[];
  name?: string;
  prompt: string;
  context?: string;
  /** Images or PDF pages sent with the prompt. Only models that read images run. */
  attachments?: QuickCompareAttachment[];
  promptTemplateId?: ObjectId;
  promptTemplateEdited?: boolean;
  /** Prompt version the text came from (the project pin when it started from there). */
  promptTemplateVersion?: number;
  /** Slot values used to fill the template. */
  promptVariables?: Record<string, string>;
  /** Id of the latest run. Finished runs keep their own id in `runs`. */
  currentRunId?: string;
  /** Finished runs, oldest first. The latest run lives on the document itself. */
  runs?: QuickCompareRun[];
  models: QuickCompareSnapshotModel[];
  /** mock when a mock scenario was sent. Otherwise the request was sent as live. */
  runner?: RunModelRunner;
  outputs: QuickCompareOutput[];
  planningScenario?: NamedPlanningScenario;
  /** Pairwise preference votes for the latest run. */
  judgments?: QuickCompareJudgment[];
  status: QuickCompareStatus;
  /** Set while the match is hidden from the active project list. */
  archivedAt?: Date;
  progress: QuickCompareProgress;
  winnerInferenceId?: string;
  /** Run that produced the winner. Omitted on older matches means the latest run. */
  winnerRunId?: string;
  winnerModelId?: string;
  /** Name and note for the winner. Every winner has one (migration 045 named older ones). */
  choice?: QuickCompareChoice;
  /** Earlier choices, oldest first. */
  choiceHistory?: QuickCompareChoiceRecord[];
  /** Models kept to test on a dataset, in the order they were kept. They stay across reruns. */
  finalistInferenceIds?: string[];
  /** The most a model may cost and the longest it may take. Models over them still run. They stay across reruns. */
  mustHaves?: MustHaves;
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

export interface RerunQuickCompareInput {
  prompt: string;
  /** When set, the next run uses these models. Omitted reruns keep the current models. */
  inferenceIds?: string[];
  /** Case files to send with the next run. null or [] removes them; omitted keeps them. */
  attachmentFileIds?: string[] | null;
  /** Mock scenario the worker plays instead of calling models. Omitted: the live path. */
  mockScenario?: string;
}

export interface CreateQuickCompareInput {
  projectId: string;
  teamId?: string | null;
  /** Scenario id, or null/omitted for General. */
  scenarioId?: string | null;
  categoryId: string;
  providerSlugs?: string[];
  topN?: number;
  /** When set, run these inference models instead of the category top N. */
  inferenceIds?: string[];
  name?: string;
  prompt: string;
  context?: string;
  /** Case files (see CaseFileService) to send with the prompt. */
  attachmentFileIds?: string[];
  promptTemplateId?: string;
  promptTemplateVersion?: number;
  promptVariables?: Record<string, string>;
  mustHaves?: MustHaves;
  mockScenario?: string;
  workloadProfile?: { scenario?: "low" | "base" | "high" };
  inlineScenario?: { name: string; scenario: NamedPlanningScenario["scenario"] };
}

export type QuickCompareShortlistStatus = "appended" | "winner_recorded" | "unresolved";

export interface SetQuickCompareWinnerInput {
  inferenceId: string;
  /** What the member calls this choice, e.g. "Support apology email". Required. */
  name: string;
  note?: string;
  /** Finished run to take the winner from. Omitted means the latest run. */
  runId?: string;
  benchmarkId?: string;
}

export interface AddQuickCompareJudgmentInput {
  leftInferenceId: string;
  rightInferenceId: string;
  preference: QuickCompareJudgmentPreference;
  stars?: QuickCompareJudgmentStars;
  /** Defaults to user. llm_judge stores judge votes alongside human ones. */
  rater?: QuickCompareJudgmentRater;
}

export class QuickCompareNotFoundError extends Error {
  constructor(id: string) {
    super(`Trial "${id}" not found`);
    this.name = "QuickCompareNotFoundError";
  }
}

export class QuickCompareInvalidStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuickCompareInvalidStateError";
  }
}

export class QuickCompareFeatureDisabledError extends Error {
  constructor() {
    super("Quick Compare is not enabled for this organization");
    this.name = "QuickCompareFeatureDisabledError";
  }
}

export class QuickCompareLiveCategoryUnsupportedError extends Error {
  constructor(categoryId: string) {
    super(
      `Live Quick Compare runs are not supported for category "${categoryId}". Ranking/preview still works.`,
    );
    this.name = "QuickCompareLiveCategoryUnsupportedError";
  }
}

export const QUICK_COMPARE_TERMINAL_STATUSES: readonly QuickCompareStatus[] = [
  "completed",
  "failed",
  "cancelled",
];

export const QUICK_COMPARE_ACTIVE_STATUSES: readonly QuickCompareStatus[] = ["queued", "running"];
