import type { ObjectId } from "mongodb";
import type { RunModelSnapshot } from "../../../../modules/platform-models/run-model";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import type { PresetRequirements } from "../../../../modules/presets/preset.schema";
import type {
  Recommendation,
  RecommendationMetadata,
  RecommendationTier,
} from "../../../../modules/recommendation-engine/recommendation.schema";
import type {
  EvaluationFailureSource,
  EvaluationOperatorFailureCode,
} from "./evaluation-failure-message";
import type {
  EvaluationCanonicalDatasetLink,
  EvaluationChampionSelection,
  EvaluationBaseline,
  EvaluationDataPolicy,
  EvaluationGovernanceDecision,
  EvaluationDriftWatchConfig,
} from "./evaluation-governance.schema";

export type {
  EvaluationCanonicalDatasetLink,
  EvaluationChampionSelection,
  EvaluationBaseline,
  EvaluationDataPolicy,
  EvaluationGovernanceDecision,
  EvaluationDriftWatchConfig,
  DriftWatchType,
} from "./evaluation-governance.schema";
export {
  DRIFT_WATCH_TYPES,
  DEFAULT_DRIFT_WATCH_TYPES,
  EvaluationAcceptChampionError,
  EvaluationDriftWatchError,
} from "./evaluation-governance.schema";

// ── Collections ─────────────────────────────────────────────────────

export const EVALUATIONS_COLLECTION = "evaluations";
export const EVALUATION_RESULTS_COLLECTION = "evaluationResults";
export const EVALUATION_TRACES_COLLECTION = "evaluationTraces";
export const EVALUATION_ARTIFACTS_COLLECTION = "evaluationArtifacts";

// ── Status ──────────────────────────────────────────────────────────

/** Definition lifecycle (kind=definition). */
export type DefinitionStatus = "draft" | "active" | "archived";

/** Run execution lifecycle (kind=run). */
export type RunStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export type EvaluationStatus = DefinitionStatus | RunStatus;

export interface EvaluationTraceEvent {
  run_id: string;
  event_type: "tool_call" | "tool_result" | "agent_message" | "error" | "state_update";
  timestamp: string;
  step_id?: string;
  parent_step_id?: string;
  payload?: Record<string, unknown>;
}

export interface EvaluationTraceDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  evaluationId: ObjectId;
  /** Deterministic callback idempotency key. */
  eventKey: string;
  eventType: EvaluationTraceEvent["event_type"];
  timestamp: Date;
  stepId?: string;
  parentStepId?: string;
  modelId?: ObjectId;
  tags: string[];
  metadata: Record<string, unknown>;
  status?: string;
  payload?: Record<string, unknown>;
  createdAt: Date;
}

export interface EvaluationArtifactDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  evaluationId: ObjectId;
  /** Deterministic callback idempotency key. */
  artifactKey: string;
  traceEventKey: string;
  type: string;
  name?: string;
  uri?: string;
  contentType?: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export type EvaluationKind = "definition" | "run";

export type EvaluationRunTrigger = "initial" | "manual_rerun" | "drift";

// ── Config ──────────────────────────────────────────────────────────

export interface EvaluationConfig {
  metrics: string[];
  runsPerSample: number;
  temperature?: number;
  inferenceSettings?: Record<string, unknown>;
  /** Stable sampling seed forwarded to the execution request. */
  seed?: number;
  /** Requested parallel work limit for the execution orchestrator. */
  concurrency?: number;
  /** Per-run limits, enforced by capable execution adapters. */
  budget?: { maxCostUsd?: number; maxTokens?: number };
  timeoutSeconds?: number;
  maxRetries?: number;
  /** Provider/model parameters forwarded with inference settings. */
  parameters?: Record<string, unknown>;
}

export type EvaluationRunMode = "full" | "sample";
export type EvaluationPreset = "performance" | "cost" | "balanced";

export interface EvaluationOptions {
  enableConfidenceScoring: boolean;
  trackLatencyBreakdown: boolean;
  storeRawOutputs: boolean;
  continuousEvaluation?: {
    enabled: boolean;
    trigger: "weekly" | "model_release" | "dataset_version" | "drift_detection";
  };
}

export interface EvaluationProgress {
  completed: number;
  total: number;
}

export interface EvaluationRecommendationSet {
  presetName: string;
  generatedAt: Date;
  recommendations: Recommendation[];
  metadata: RecommendationMetadata;
  selectedTier?: RecommendationTier;
  selectedBy?: ObjectId;
  selectedAt?: Date;
  overrideReason?: string;
}

// ── Sharing ─────────────────────────────────────────────────────────

export interface SharedWith {
  userId: ObjectId;
  sharedAt: Date;
  sharedBy: ObjectId;
}

export interface ShareEvaluationInput {
  userIds: string[];
}

// ── Summary ─────────────────────────────────────────────────────────

export interface ModelResult {
  modelId: ObjectId;
  scores: Record<string, number>;
  rank: number;
}

export interface EvaluationSummary {
  modelResults: ModelResult[];
}

// ── Evaluation document ─────────────────────────────────────────────

export interface EvaluationDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId;
  projectId?: ObjectId;
  /** When absent, treated as legacy flat evaluation (pre–definition/run split). */
  kind?: EvaluationKind;
  /** Parent definition for kind=run. */
  definitionId?: ObjectId;
  /** Last-used metrics config on kind=definition (for re-runs). */
  defaultConfig?: EvaluationConfig;
  /** How this run was triggered (kind=run). */
  runTrigger?: EvaluationRunTrigger;
  name: string;
  description?: string;
  /** Catalog scenario for this evaluation (catalog-only in v1). */
  scenarioId?: string;
  /** Parent workspace (preset with presetKind workspace). */
  presetId?: ObjectId;
  /** Model shortlist before running the evaluation. */
  shortlistedModelIds?: string[];
  requirements?: PresetRequirements;
  /** Required when status is not `draft`. */
  datasetId?: ObjectId;
  datasetVersion?: number;
  modelIds: ObjectId[];
  config?: EvaluationConfig;
  runMode?: EvaluationRunMode;
  evaluationPreset?: EvaluationPreset;
  options?: EvaluationOptions;
  status: EvaluationStatus;
  /**
   * User-facing reason when a run fails. Credit problems are specific.
   * Other failures use a generic message; the original detail is logged.
   */
  errorMessage?: string;
  /** Operator code. Never return on customer APIs. */
  failureCode?: EvaluationOperatorFailureCode;
  /** Redacted original detail. Never return on customer APIs. */
  failureDetail?: string;
  /** Where the failure was recorded. Never return on customer APIs. */
  failureSource?: EvaluationFailureSource;
  /** Status to restore when an archived definition is brought back. */
  statusBeforeArchive?: "draft" | "active";
  progress?: EvaluationProgress;
  startedAt?: Date;
  completedAt?: Date;
  summary?: EvaluationSummary;
  recommendations?: EvaluationRecommendationSet;
  sharedWith?: SharedWith[];
  canonicalDataset?: EvaluationCanonicalDatasetLink;
  /** Champion model for this evaluation run. */
  championSelection?: EvaluationChampionSelection;
  driftWatch?: EvaluationDriftWatchConfig;
  /** Approved governance baseline configured on a definition. */
  baseline?: EvaluationBaseline;
  /** Gate evaluation captured when this run completed. */
  governanceDecision?: EvaluationGovernanceDecision;
  /** Retention and raw-data access policy inherited by runs. */
  dataPolicy?: EvaluationDataPolicy;
  /** Client-provided replay protection key for run creation. */
  idempotencyKey?: string;
  /** Set when this run was created from a drift alert re-evaluate action. */
  triggeredByDriftAlertId?: ObjectId;
  /** Models dispatched on this run. Display uses this snapshot, not a later catalog lookup. */
  modelSnapshots?: Array<RunModelSnapshot & { modelId: string }>;
  /** Upstream connection used for each catalog provider when this run was dispatched. */
  billingRoutes?: Array<{
    providerId: string;
    billingProvider: string;
    connectionId?: string;
  }>;
  /** Member who started the latest run. Provider cost and the credit charge use this actor. */
  spendActorId?: ObjectId;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

// ── Evaluation result document (per sample per model per run) ───────

export interface EvaluationResultDocument {
  _id: ObjectId;
  evaluationId: ObjectId;
  organizationId: ObjectId;
  modelId: ObjectId;
  /** Stable dataset test-case identity, preserved across dataset versions. */
  caseId: string;
  caseKind: string;
  tags: string[];
  caseMetadata: Record<string, unknown>;
  sampleIndex: number;
  runIndex: number;
  /** Attempt number for this case/model pair. */
  attempt: number;
  attemptState: "succeeded" | "failed" | "cancelled";
  attemptError?: {
    code?: string;
    message: string;
  };
  evaluatorEvidence: Record<string, unknown>;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  scores: Record<string, number>;
  metadata: {
    latencyMs: number;
    tokenCount: number;
    cost: number;
    promptTokens?: number;
    completionTokens?: number;
    cachedTokens?: number;
    reasoningTokens?: number;
    providerCostUsd?: number;
    finishReason?: string;
    nativeFinishReason?: string;
    generationId?: string;
    servedModel?: string;
    provider?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface EvaluationResultFilters {
  modelId?: ObjectId;
  tags?: string[];
  metadataKey?: string;
  metadataValue?: string;
  scoreMetric?: string;
  minScore?: number;
  status?: EvaluationResultDocument["attemptState"];
}

export interface EvaluationTraceFilters {
  modelId?: ObjectId;
  tags?: string[];
  metadataKey?: string;
  metadataValue?: string;
  status?: string;
  eventType?: EvaluationTraceDocument["eventType"];
}

// ── Input types ─────────────────────────────────────────────────────

export interface CreateEvaluationInput {
  teamId: string;
  projectId?: string;
  name: string;
  description?: string;
  presetId?: string;
  scenarioId?: string;
  requirements?: PresetRequirements;
  shortlistedModelIds?: string[];
  /** Omit for draft evaluations created before dataset selection. */
  datasetId?: string;
  datasetVersion?: number;
  modelIds?: string[];
  triggeredByDriftAlertId?: string;
  runMode?: EvaluationRunMode;
  evaluationPreset?: EvaluationPreset;
  options?: Partial<EvaluationOptions>;
  config?: {
    metrics: string[];
    runsPerSample: number;
    temperature?: number;
    inferenceSettings?: Record<string, unknown>;
    seed?: number;
    concurrency?: number;
    budget?: { maxCostUsd?: number; maxTokens?: number };
    timeoutSeconds?: number;
    maxRetries?: number;
    parameters?: Record<string, unknown>;
  };
  runTrigger?: EvaluationRunTrigger;
  /** Watched evaluation this drift run belongs to. */
  definitionId?: string;
  /** When true, creates a draft evaluation (scenario + models only). */
  draft?: boolean;
}

export interface UpdateEvaluationInput {
  name?: string;
  description?: string;
  scenarioId?: string;
  requirements?: Partial<PresetRequirements>;
  shortlistedModelIds?: string[];
  datasetId?: string;
  datasetVersion?: number;
  modelIds?: string[];
  driftWatch?: EvaluationDriftWatchConfig | null;
  defaultConfig?: EvaluationConfig;
  status?: DefinitionStatus;
}

export interface CreateEvaluationRunInput {
  trigger?: EvaluationRunTrigger;
  triggeredByDriftAlertId?: string;
  config?: EvaluationConfig;
  idempotencyKey?: string;
}

// ── Tier limits (evaluations per month per org) ─────────────────────
// -1 means unlimited

/** @deprecated Credits-only gating — kept for legacy docs/tests. */
export const TIER_EVALUATION_LIMITS: Record<OrganizationPlan, number> = {
  free: 0,
  starter: 0,
  growth: 0,
  business: 0,
  enterprise: -1,
};

// ── Evaluator registry contract ─────────────────────────────────────
//
// This list intentionally contains only metric identifiers implemented by the
// execution plane. Adding a metric requires an evaluator implementation and a
// matching contract test; product labels alone must never create a score.
export const EVALUATION_METRIC_DEFINITIONS = [
  {
    id: "accuracy",
    label: "Reference accuracy",
    description: "Deterministic token coverage against the expected text.",
    applicableKinds: ["text_generation", "chat", "rag", "structured_output"],
  },
  {
    id: "completeness",
    label: "Reference completeness",
    description: "Coverage of required content in the expected text.",
    applicableKinds: ["text_generation", "chat", "rag", "structured_output"],
  },
  {
    id: "output_presence",
    label: "Output presence",
    description: "Whether the application produced a non-empty output.",
    applicableKinds: ["text_generation", "chat", "rag", "structured_output"],
  },
  {
    id: "formatCompliance",
    label: "JSON format compliance",
    description: "Whether output is valid JSON with the expected top-level type.",
    applicableKinds: ["structured_output"],
  },
  {
    id: "tool_accuracy",
    label: "Tool-call accuracy",
    description: "Tool names and arguments match the expected calls.",
    applicableKinds: ["agent"],
  },
  {
    id: "completion_rate",
    label: "Tool trajectory completion",
    description: "Expected tool calls completed by the agent.",
    applicableKinds: ["agent"],
  },
  {
    id: "task_success_rate",
    label: "Agent task success",
    description: "Expected agent tool trajectory completed successfully.",
    applicableKinds: ["agent"],
  },
] as const;

export const AVAILABLE_METRICS = EVALUATION_METRIC_DEFINITIONS.map(
  ({ id }) => id,
) as [
  (typeof EVALUATION_METRIC_DEFINITIONS)[number]["id"],
  ...(typeof EVALUATION_METRIC_DEFINITIONS)[number]["id"][],
];

export type EvaluationMetric = (typeof AVAILABLE_METRICS)[number];

// ── Error classes ───────────────────────────────────────────────────

export class EvaluationNotFoundError extends Error {
  constructor(id: string) {
    super(`Evaluation "${id}" not found`);
    this.name = "EvaluationNotFoundError";
  }
}

export class EvaluationLimitError extends Error {
  constructor(limit: number) {
    super(
      `Organization has reached the monthly evaluation limit (${limit}) for its current plan. Please upgrade to run more evaluations.`,
    );
    this.name = "EvaluationLimitError";
  }
}

export class EvaluationInvalidStateError extends Error {
  constructor(currentStatus: string, attemptedAction: string, message?: string) {
    super(
      message ??
        `Cannot ${attemptedAction} an evaluation with status "${currentStatus}"`,
    );
    this.name = "EvaluationInvalidStateError";
  }
}
