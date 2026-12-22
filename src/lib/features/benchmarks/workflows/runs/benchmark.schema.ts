import type { ObjectId } from "mongodb";
import type { RunFrequency } from "../../../../run-frequency";
import { TICKET_ROUTING_METRICS, TICKET_ROUTING_METRIC_IDS } from "./ticket-routing";
import type { RunModelSnapshot } from "../../../../modules/platform-models/run-model";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import type { BenchmarkRequirements } from "../../../../modules/projects/project.schema";
import type {
  Recommendation,
  RecommendationMetadata,
  RecommendationTier,
} from "../../../../modules/recommendation-engine/recommendation.schema";
import type {
  BenchmarkFailureSource,
  BenchmarkOperatorFailureCode,
} from "./benchmark-failure-message";
import type {
  BenchmarkCanonicalDatasetLink,
  BenchmarkApprovedModel,
  BenchmarkRecommendation,
  BenchmarkBaseline,
  BenchmarkDataPolicy,
  BenchmarkGovernanceDecision,
  BenchmarkDriftWatchConfig,
} from "./benchmark-governance.schema";

export type {
  BenchmarkCanonicalDatasetLink,
  BenchmarkApprovedModel,
  BenchmarkRecommendation,
  BenchmarkBaseline,
  BenchmarkDataPolicy,
  BenchmarkGovernanceDecision,
  BenchmarkDriftWatchConfig,
  DriftWatchType,
} from "./benchmark-governance.schema";
export {
  DRIFT_WATCH_TYPES,
  DEFAULT_DRIFT_WATCH_TYPES,
  BenchmarkApproveModelError,
  BenchmarkDriftWatchError,
} from "./benchmark-governance.schema";

// ── Collections ─────────────────────────────────────────────────────

export const BENCHMARKS_COLLECTION = "benchmarks";
export const BENCHMARK_RESULTS_COLLECTION = "benchmarkResults";
export const BENCHMARK_TRACES_COLLECTION = "benchmarkTraces";
export const BENCHMARK_ARTIFACTS_COLLECTION = "benchmarkArtifacts";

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

export type BenchmarkStatus = DefinitionStatus | RunStatus;

export interface BenchmarkTraceEvent {
  run_id: string;
  event_type: "tool_call" | "tool_result" | "agent_message" | "error" | "state_update";
  timestamp: string;
  step_id?: string;
  parent_step_id?: string;
  payload?: Record<string, unknown>;
}

export interface BenchmarkTraceDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  benchmarkId: ObjectId;
  /** Deterministic callback idempotency key. */
  eventKey: string;
  eventType: BenchmarkTraceEvent["event_type"];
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

export interface BenchmarkArtifactDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  benchmarkId: ObjectId;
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

/**
 * "decision": a model decision made without a benchmark. It has no dataset and no runs, only
 * the proposal, its approval and the written reason why no benchmark ran.
 */
export type BenchmarkKind = "definition" | "run" | "decision";

export type BenchmarkRunTrigger = "initial" | "manual_rerun" | "scheduled" | "drift" | "example_copy";

// ── Config ──────────────────────────────────────────────────────────

export interface BenchmarkJudgeConfig {
  modelId: string;
  /** Defaults to 0 so judge scores move as little as the provider allows. */
  temperature?: number;
  seed?: number;
  /** Identifies the prompt text. Scores from a different id are not comparable. */
  promptTemplateId?: string;
}

export function readBenchmarkJudgeConfig(value: unknown): BenchmarkJudgeConfig | undefined {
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

export interface BenchmarkConfig {
  metrics: string[];
  runsPerSample: number;
  temperature?: number;
  inferenceSettings?: Record<string, unknown>;
  /** Stable sampling seed forwarded to the execution request. */
  seed?: number;
  /** Judge model for llm_judge metrics. Omitted when every metric is deterministic. */
  judge?: BenchmarkJudgeConfig;
  /** Requested parallel work limit for the execution orchestrator. */
  concurrency?: number;
  /** Per-run limits, enforced by capable execution adapters. */
  budget?: { maxCostUsd?: number; maxTokens?: number };
  timeoutSeconds?: number;
  maxRetries?: number;
  /** Provider/model parameters forwarded with inference settings. */
  parameters?: Record<string, unknown>;
  /** Run only the first N cases ("Quick check"). Absent runs every case. */
  caseLimit?: number;
  /** Which simple profile filled the run controls; "custom" once edited by hand. Display only. */
  runProfile?: import("./run-profile").BenchmarkRunProfile;
}

export type BenchmarkRunMode = "full" | "sample";
export type BenchmarkProject = "performance" | "cost" | "balanced";

export interface BenchmarkOptions {
  enableConfidenceScoring: boolean;
  trackLatencyBreakdown: boolean;
  storeRawOutputs: boolean;
}

/** Repeat runs of a benchmark. Stored on its definition; absent means it runs only by hand. */
export interface BenchmarkSchedule {
  /** As chosen. The run limits can hold it back; see `run-limits.ts`. */
  frequency: RunFrequency;
  /** Runs are recorded and charged as this person's. */
  setBy: ObjectId;
  /** When it was turned on. The first run comes one interval later. */
  since: Date;
  /** When a run was last due and taken, whether or not it could start. */
  lastRunAt?: Date;
  /** Why the last one couldn't start. Cleared when one does. */
  problem?: string;
}

export interface BenchmarkProgress {
  completed: number;
  total: number;
}

export interface BenchmarkRecommendationSet {
  projectName: string;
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

export interface ShareBenchmarkInput {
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

export interface BenchmarkSummary {
  modelResults: ModelResult[];
}

// ── Benchmark document ─────────────────────────────────────────────

export interface BenchmarkSourceMatch {
  matchId: string;
  prompt: string;
  context?: string;
  unavailableModels?: string[];
  /** Files sent with the prompt, for the first case made from it. */
  attachments?: Array<{ fileId: string; name: string; mimeType: string }>;
  /** What the chosen model answered, offered as that case's expected answer. */
  answer?: { text: string; modelName: string };
}

/**
 * The project prompt and version a benchmark sends. Every run of the benchmark uses it; null means
 * no prompt (dataset inputs go as they are). A newer version is only used once someone picks it.
 */
export interface BenchmarkPromptChoice {
  templateId: string;
  version: number;
}

/** Project prompt version a run used. Text is copied so later edits never change what was tested. */
export interface BenchmarkPromptSnapshot {
  templateId: string;
  version: number;
  name: string;
  body: string;
}

export interface BenchmarkDocument {
  sourceMatch?: BenchmarkSourceMatch;
  _id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId;
  /** When absent, treated as legacy flat benchmark (pre–definition/run split). */
  kind?: BenchmarkKind;
  /** Parent definition for kind=run. */
  definitionId?: ObjectId;
  /** Source shown when editing a copied draft. */
  copiedFrom?: {
    benchmarkId: string;
    name: string;
    runId?: string;
    runNumber?: number;
  };
  /** Last-used metrics config on kind=definition (for re-runs). */
  defaultConfig?: BenchmarkConfig;
  /** How this run was triggered (kind=run). */
  runTrigger?: BenchmarkRunTrigger;
  name: string;
  description?: string;
  /** Catalog scenario for this benchmark (catalog-only in v1). */
  scenarioId?: string;
  /** Parent project. */
  projectId?: ObjectId;
  /** Model shortlist before running the benchmark. */
  shortlistedModelIds?: string[];
  requirements?: BenchmarkRequirements;
  /** Prompt every run of this benchmark sends (definitions and legacy flat benchmarks). Null = none. */
  promptChoice?: BenchmarkPromptChoice | null;
  /** Required when status is not `draft`. */
  datasetId?: ObjectId;
  datasetVersion?: number;
  modelIds: ObjectId[];
  config?: BenchmarkConfig;
  runMode?: BenchmarkRunMode;
  benchmarkProject?: BenchmarkProject;
  options?: BenchmarkOptions;
  status: BenchmarkStatus;
  /**
   * User-facing reason when a run fails. Credit problems are specific.
   * Other failures use a generic message; the original detail is logged.
   */
  errorMessage?: string;
  /** Operator code. Never return on customer APIs. */
  failureCode?: BenchmarkOperatorFailureCode;
  /** Redacted original detail. Never return on customer APIs. */
  failureDetail?: string;
  /** Where the failure was recorded. Never return on customer APIs. */
  failureSource?: BenchmarkFailureSource;
  /** Status to restore when an archived definition is brought back. */
  statusBeforeArchive?: "draft" | "active";
  progress?: BenchmarkProgress;
  startedAt?: Date;
  completedAt?: Date;
  summary?: BenchmarkSummary;
  recommendations?: BenchmarkRecommendationSet;
  sharedWith?: SharedWith[];
  canonicalDataset?: BenchmarkCanonicalDatasetLink;
  /** ApprovedModel model for this benchmark run. */
  approvedModel?: BenchmarkApprovedModel;
  /** Latest model decision submitted for approval (see BenchmarkRecommendation). */
  recommendation?: BenchmarkRecommendation;
  driftWatch?: BenchmarkDriftWatchConfig;
  /** Repeat runs (kind=definition). */
  schedule?: BenchmarkSchedule;
  /** Approved governance baseline configured on a definition. */
  baseline?: BenchmarkBaseline;
  /** Gate benchmark captured when this run completed. */
  governanceDecision?: BenchmarkGovernanceDecision;
  /** Retention and raw-data access policy inherited by runs. */
  dataPolicy?: BenchmarkDataPolicy;
  /** Client-provided replay protection key for run creation. */
  idempotencyKey?: string;
  /** Set when this run was created from a drift alert re-evaluate action. */
  triggeredByDriftAlertId?: ObjectId;
  /** Models dispatched on this run. Display uses this snapshot, not a later catalog lookup. */
  modelSnapshots?: Array<RunModelSnapshot & { modelId: string }>;
  /** Project prompt this run sent. Absent when the benchmark had none. */
  promptSnapshot?: BenchmarkPromptSnapshot;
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

// ── Benchmark result document (per sample per model per run) ───────

export interface BenchmarkResultDocument {
  _id: ObjectId;
  benchmarkId: ObjectId;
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
    /** Null when unknown: the provider reported none and the model has no fixed price. */
    cost: number | null;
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

export interface BenchmarkResultFilters {
  modelId?: ObjectId;
  tags?: string[];
  metadataKey?: string;
  metadataValue?: string;
  scoreMetric?: string;
  minScore?: number;
  status?: BenchmarkResultDocument["attemptState"];
}

export interface BenchmarkTraceFilters {
  modelId?: ObjectId;
  tags?: string[];
  metadataKey?: string;
  metadataValue?: string;
  status?: string;
  eventType?: BenchmarkTraceDocument["eventType"];
}

// ── Input types ─────────────────────────────────────────────────────

export interface CreateBenchmarkInput {
  sourceMatch?: BenchmarkSourceMatch;
  teamId: string;
  name: string;
  description?: string;
  projectId?: string;
  scenarioId?: string;
  requirements?: BenchmarkRequirements;
  shortlistedModelIds?: string[];
  /** The prompt every run sends. Omit to start from the project's default prompt; null for none. */
  promptChoice?: BenchmarkPromptChoice | null;
  /** Omit for draft benchmarks created before dataset selection. */
  datasetId?: string;
  datasetVersion?: number;
  modelIds?: string[];
  triggeredByDriftAlertId?: string;
  runMode?: BenchmarkRunMode;
  benchmarkProject?: BenchmarkProject;
  options?: Partial<BenchmarkOptions>;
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
    judge?: BenchmarkJudgeConfig;
  };
  runTrigger?: BenchmarkRunTrigger;
  /** Watched benchmark this drift run belongs to. */
  definitionId?: string;
  /** When true, creates a draft benchmark (scenario + models only). */
  draft?: boolean;
}

export interface UpdateBenchmarkInput {
  name?: string;
  description?: string;
  scenarioId?: string;
  requirements?: Partial<BenchmarkRequirements>;
  shortlistedModelIds?: string[];
  datasetId?: string;
  datasetVersion?: number;
  modelIds?: string[];
  /** Null for no prompt. */
  promptChoice?: BenchmarkPromptChoice | null;
  driftWatch?: BenchmarkDriftWatchConfig | null;
  defaultConfig?: BenchmarkConfig;
  status?: DefinitionStatus;
}

export interface CreateBenchmarkRunInput {
  trigger?: BenchmarkRunTrigger;
  triggeredByDriftAlertId?: string;
  config?: BenchmarkConfig;
  idempotencyKey?: string;
}

// ── Tier limits (benchmarks per month per org) ─────────────────────
// -1 means unlimited

/** @deprecated Credits-only gating — kept for legacy docs/tests. */
export const TIER_BENCHMARK_LIMITS: Record<OrganizationPlan, number> = {
  free: 0,
  starter: 0,
  growth: 0,
  business: 0,
  enterprise: -1,
};

// ── Evaluator registry contract ─────────────────────────────────────
//
// This list intentionally contains only metric identifiers implemented by the
// benchmark runtime (workflows/runtime). Adding a metric requires an evaluator
// implementation and a test; product labels alone must never create a score.
export const BENCHMARK_METRIC_DEFINITIONS = [
  {
    id: "accuracy",
    label: "Reference overlap",
    description: "How many of the expected text's words the answer contains.",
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
    id: "field_accuracy",
    label: "Field accuracy",
    description: "Share of the dataset's fields the model extracted correctly, after normalizing money, dates and text.",
    applicableKinds: ["structured_output", "text_generation"],
    family: "generation",
    scope: "end_to_end",
    output: "numeric",
    scorer: "deterministic",
  },
  {
    id: "line_item_f1",
    label: "Line-item F1",
    description: "How well list fields, like a receipt's line items, match item by item.",
    applicableKinds: ["structured_output", "text_generation"],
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
    id: "citation_accuracy",
    label: "Citation accuracy",
    description:
      "Share of cited sentences that their cited chunks support. Scored only when the answer cites chunks, so ask for citations in the prompt.",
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
    id: "rubric_score",
    label: "Criteria met",
    description:
      "Share of the dataset's pass/fail criteria, plus each case's own, that the answer meets. The judge sees the question, the answer and the criteria.",
    applicableKinds: ["text_generation", "chat", "rag", "structured_output", "agent"],
    family: "generation",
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
    id: "recall_at_5",
    label: "Recall@5",
    description: "Share of the relevant documents an embedding model ranks in its top 5.",
    applicableKinds: ["retrieval"],
    family: "retrieval",
    scope: "retriever",
    output: "numeric",
    scorer: "deterministic",
  },
  {
    id: "mrr",
    label: "Mean reciprocal rank",
    description: "How high the first relevant document ranks: 1 for first place, 0.5 for second, and so on.",
    applicableKinds: ["retrieval"],
    family: "retrieval",
    scope: "retriever",
    output: "numeric",
    scorer: "deterministic",
  },
  {
    id: "ndcg_at_5",
    label: "nDCG@5",
    description: "How close the top 5 ranking is to the ideal order, counting higher places more.",
    applicableKinds: ["retrieval"],
    family: "retrieval",
    scope: "retriever",
    output: "numeric",
    scorer: "deterministic",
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

export const LLM_JUDGE_METRIC_IDS = BENCHMARK_METRIC_DEFINITIONS.filter(
  (metric) => metric.scorer === "llm_judge",
).map((metric) => metric.id);

export function metricUsesJudge(metricId: string): boolean {
  return (LLM_JUDGE_METRIC_IDS as readonly string[]).includes(metricId);
}

/** Metrics that must not be averaged into the model rank. */
export const RANK_EXCLUDED_METRIC_IDS = [
  "faithfulness",
  "citation_accuracy",
  "answer_relevancy",
  "contextual_precision",
  "contextual_recall",
  "contextual_relevancy",
  "label_match",
] as const;

export const AVAILABLE_METRICS = BENCHMARK_METRIC_DEFINITIONS.map(
  ({ id }) => id,
) as [
  (typeof BENCHMARK_METRIC_DEFINITIONS)[number]["id"],
  ...(typeof BENCHMARK_METRIC_DEFINITIONS)[number]["id"][],
];

export type BenchmarkMetric = (typeof AVAILABLE_METRICS)[number];

// ── Error classes ───────────────────────────────────────────────────

export class BenchmarkNotFoundError extends Error {
  constructor(id: string) {
    super(`Benchmark "${id}" not found`);
    this.name = "BenchmarkNotFoundError";
  }
}

export class BenchmarkLimitError extends Error {
  constructor(limit: number) {
    super(
      `Organization has reached the monthly benchmark limit (${limit}) for its current plan. Please upgrade to run more benchmarks.`,
    );
    this.name = "BenchmarkLimitError";
  }
}

export class BenchmarkInvalidStateError extends Error {
  constructor(currentStatus: string, attemptedAction: string, message?: string) {
    super(
      message ??
        `Cannot ${attemptedAction} a benchmark with status "${currentStatus}"`,
    );
    this.name = "BenchmarkInvalidStateError";
  }
}
