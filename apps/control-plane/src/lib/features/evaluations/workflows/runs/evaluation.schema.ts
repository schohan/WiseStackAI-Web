import type { ObjectId } from "mongodb";
import { TICKET_ROUTING_METRICS, TICKET_ROUTING_METRIC_IDS } from "./ticket-routing";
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
  EvaluationChampionProposal,
  EvaluationBaseline,
  EvaluationDataPolicy,
  EvaluationGovernanceDecision,
  EvaluationDriftWatchConfig,
} from "./evaluation-governance.schema";

export type {
  EvaluationCanonicalDatasetLink,
  EvaluationChampionSelection,
  EvaluationChampionProposal,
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

export type EvaluationRunTrigger = "initial" | "manual_rerun" | "drift" | "example_copy";

// ── Config ──────────────────────────────────────────────────────────

export interface EvaluationJudgeConfig {
  modelId: string;
  /** Defaults to 0 so judge scores move as little as the provider allows. */
  temperature?: number;
  seed?: number;
  /** Identifies the prompt text. Scores from a different id are not comparable. */
  promptTemplateId?: string;
}

export function readEvaluationJudgeConfig(value: unknown): EvaluationJudgeConfig | undefined {
	if (!value || typeof value !== "object") return undefined;
	const judge = value as Record<string, unknown>;
	if (typeof judge.modelId !== "string" || !judge.modelId) return undefined;
	return {
		modelId: judge.modelId,
		...(typeof judge.temperature === "number" ? { temperature: judge.temperature } : {}),
		...(typeof judge.seed === "number" ? { seed: judge.seed } : {}),
		...(typeof judge.promptTemplateId === "string" ? { promptTemplateId: judge.promptTemplateId } : {}),
	};
}

export const JUDGE_PROMPT_TEMPLATE_ID = "rag-claim-v1";

export interface EvaluationConfig {
  metrics: string[];
  runsPerSample: number;
  temperature?: number;
  inferenceSettings?: Record<string, unknown>;
  /** Stable sampling seed forwarded to the execution request. */
  seed?: number;
  /** Judge model for llm_judge metrics. Omitted when every metric is deterministic. */
  judge?: EvaluationJudgeConfig;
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
  /** The judge model is shown, and left out of the automatic rank. */
  selfJudged?: boolean;
}

export interface EvaluationSummary {
  modelResults: ModelResult[];
}

// ── Evaluation document ─────────────────────────────────────────────

export interface EvaluationSourceMatch {
  matchId: string;
  prompt: string;
  context?: string;
  unavailableModels?: string[];
}

export interface EvaluationDocument {
  sourceMatch?: EvaluationSourceMatch;
  _id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId;
  projectId?: ObjectId;
  /** When absent, treated as legacy flat evaluation (pre–definition/run split). */
  kind?: EvaluationKind;
  /** Parent definition for kind=run. */
  definitionId?: ObjectId;
  /** Source shown when editing a copied draft. */
  copiedFrom?: {
    evaluationId: string;
    name: string;
    runId?: string;
    runNumber?: number;
    evaluationDatasetId?: string;
  };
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
  /** Latest model decision submitted for approval (see EvaluationChampionProposal). */
  championProposal?: EvaluationChampionProposal;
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
  /** Judge copied onto the run. Historical scores keep this identity. */
  judgeSnapshot?: {
    modelId: string;
    displayName: string;
    promptTemplateId: string;
    temperature: number;
  };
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
    judgeTokens?: number;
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
  sourceMatch?: EvaluationSourceMatch;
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
    judge?: EvaluationJudgeConfig;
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
    label: "Reference overlap",
    description: "Deterministic token coverage against the expected text.",
    applicableKinds: ["text_generation", "chat", "rag", "structured_output"],
    family: "generation",
    scope: "end_to_end",
    output: "numeric",
    scorer: "deterministic",
  },
  {
    id: "completeness",
    label: "Reference completeness",
    description: "Coverage of required content in the expected text.",
    applicableKinds: ["text_generation", "chat", "rag", "structured_output"],
    family: "generation",
    scope: "end_to_end",
    output: "numeric",
    scorer: "deterministic",
  },
  {
    id: "output_presence",
    label: "Output presence",
    description: "Whether the application produced a non-empty output.",
    applicableKinds: ["text_generation", "chat", "rag", "structured_output"],
    family: "generation",
    scope: "end_to_end",
    output: "numeric",
    scorer: "deterministic",
  },
  {
    id: "formatCompliance",
    label: "JSON format compliance",
    description: "Whether output is valid JSON with the expected top-level type.",
    applicableKinds: ["structured_output"],
    family: "generation",
    scope: "end_to_end",
    output: "numeric",
    scorer: "deterministic",
  },
  ...TICKET_ROUTING_METRIC_IDS.map((id) => ({
    id,
    label: TICKET_ROUTING_METRICS[id],
    description: {
      routing_queue_match: "The queue exactly matches the expected queue.",
      routing_ticket_pass: "Both topic and queue exactly match their expected values.",
      routing_topic_match: "The topic exactly matches the expected topic.",
      routing_valid_output: "The output is a JSON object with non-empty topic and queue strings.",
    }[id],
    applicableKinds: ["structured_output"],
    family: "generation",
    scope: "end_to_end",
    output: "numeric",
    scorer: "deterministic",
  } as const)),
  {
    id: "tool_accuracy",
    label: "Tool-call accuracy",
    description: "Tool names and arguments match the expected calls.",
    applicableKinds: ["agent"],
    family: "agent",
    scope: "tool",
    output: "numeric",
    scorer: "deterministic",
  },
  {
    id: "completion_rate",
    label: "Tool trajectory completion",
    description: "Expected tool calls completed by the agent.",
    applicableKinds: ["agent"],
    family: "agent",
    scope: "trajectory",
    output: "numeric",
    scorer: "deterministic",
  },
  {
    id: "task_success_rate",
    label: "Agent task success",
    description: "Expected agent tool trajectory completed successfully.",
    applicableKinds: ["agent"],
    family: "agent",
    scope: "trajectory",
    output: "numeric",
    scorer: "deterministic",
  },
  {
    id: "faithfulness",
    label: "Faithfulness",
    description: "Share of answer claims supported by the retrieved passages.",
    applicableKinds: ["rag"],
    family: "rag",
    scope: "end_to_end",
    output: "numeric",
    scorer: "llm_judge",
  },
  {
    id: "factual_correctness",
    label: "Factual correctness",
    description: "Claim F1 between the answer and the reference answer.",
    applicableKinds: ["rag", "text_generation", "chat"],
    family: "rag",
    scope: "end_to_end",
    output: "numeric",
    scorer: "llm_judge",
  },
  {
    id: "answer_relevancy",
    label: "Answer relevancy",
    description: "Whether the answer addresses the question. Used when no reference answer exists.",
    applicableKinds: ["rag", "text_generation", "chat"],
    family: "rag",
    scope: "end_to_end",
    output: "numeric",
    scorer: "llm_judge",
  },
  {
    id: "contextual_precision",
    label: "Contextual precision",
    description: "Whether relevant passages are ranked ahead of irrelevant ones. Skipped when every model sees the same passages.",
    applicableKinds: ["rag"],
    family: "rag",
    scope: "retriever",
    output: "numeric",
    scorer: "llm_judge",
  },
  {
    id: "contextual_recall",
    label: "Contextual recall",
    description: "Share of reference claims attributable to a retrieved passage.",
    applicableKinds: ["rag"],
    family: "rag",
    scope: "retriever",
    output: "numeric",
    scorer: "llm_judge",
  },
  {
    id: "contextual_relevancy",
    label: "Contextual relevancy",
    description: "Share of retrieved passages relevant to the question.",
    applicableKinds: ["rag"],
    family: "rag",
    scope: "retriever",
    output: "numeric",
    scorer: "llm_judge",
  },
  {
    id: "label_match",
    label: "Expected label",
    description: "Whether the output contains the expected closed-set label.",
    applicableKinds: ["text_generation", "structured_output", "chat"],
    family: "safety",
    scope: "end_to_end",
    output: "discrete",
    scorer: "deterministic",
  },
  {
    id: "abstention",
    label: "Abstention",
    description: "Correct refusal on unanswerable rows, and no refusal on answerable rows.",
    applicableKinds: ["rag", "text_generation", "chat"],
    family: "rag",
    scope: "end_to_end",
    output: "numeric",
    scorer: "deterministic",
  },
] as const;

export const RETRIEVER_METRIC_IDS = [
  "contextual_precision",
  "contextual_recall",
  "contextual_relevancy",
] as const;

export const LLM_JUDGE_METRIC_IDS = EVALUATION_METRIC_DEFINITIONS.filter(
  (metric) => metric.scorer === "llm_judge",
).map((metric) => metric.id);

export function metricUsesJudge(metricId: string): boolean {
  return (LLM_JUDGE_METRIC_IDS as readonly string[]).includes(metricId);
}

/** Metrics that must not be averaged into the model rank. */
export const RANK_EXCLUDED_METRIC_IDS = [
  "faithfulness",
  "answer_relevancy",
  "contextual_precision",
  "contextual_recall",
  "contextual_relevancy",
  "label_match",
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
