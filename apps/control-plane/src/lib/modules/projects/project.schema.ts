import type { ObjectId } from "mongodb";
import { TIER_LIMITS } from "../../features/billing/workflows/accounts/billing.schema";
import type { OrganizationPlan } from "../organization/organization.schema";
import type { RecommendationTier } from "../recommendation-engine/recommendation.schema";

// ── Collection ───────────────────────────────────────────────────────

export const PROJECTS_COLLECTION = "projects";

// ── Visibility ───────────────────────────────────────────────────────

export type ProjectVisibility = "private" | "team" | "org";


// ── Project lifecycle status ───────────────────────────────────────

/** Lifecycle status for a project. Absent docs are treated as "active". */
export type ProjectStatus = "active" | "archived";

// ── Requirement sub-types ────────────────────────────────────────────

export interface PerformanceThresholds {
  mmlu?: number;
  humanEval?: number;
  [key: string]: number | undefined;
}

export interface LatencyThresholds {
  p50?: number;
  p95?: number;
  p99?: number;
}

export interface BudgetThresholds {
  monthlyUsd?: number;
  perRequestUsd?: number;
}

export interface ComplianceRequirements {
  hipaa?: boolean;
  gdpr?: boolean;
  soc2?: boolean;
  dataResidency?: string[];
}

export interface ProviderPreferences {
  preferred?: string[];
  excluded?: string[];
}

export interface DeploymentConstraints {
  type?: "api" | "on-prem" | "cloud-marketplace";
  regions?: string[];
}

export interface ProjectRequirements {
  taskType: string;
  minPerformance?: PerformanceThresholds;
  compliance?: ComplianceRequirements;
  providers?: ProviderPreferences;
  deployment?: DeploymentConstraints;
  minContextWindow?: number;
}

/**
 * A benchmark's requirements: the project's, plus limits that live on each benchmark. Models over a
 * limit are left out of the recommendations. Latency and per-request cost are measured in the run;
 * a monthly budget is projected from the workload profile.
 */
export interface BenchmarkRequirements extends ProjectRequirements {
  /** Highest average response time, in milliseconds, measured over the run. */
  maxAvgLatencyMs?: number | null;
  maxBudget?: BudgetThresholds;
}

// ── Document ─────────────────────────────────────────────────────────

/** Golden dataset designated as the canonical validation suite for this project (optional). */
export interface CanonicalDatasetLink {
  datasetId: ObjectId;
  datasetVersion: number;
  linkedAt: Date;
  linkedBy: ObjectId;
}

/** Model promoted from a completed benchmark (“current approved model”) for this project. */
export interface ValidatedSelection {
  benchmarkId: string;
  modelId: string;
  tier: RecommendationTier;
  acceptedAt: Date;
  acceptedBy: ObjectId;
}

export const DRIFT_WATCH_TYPES = [
  "economic",
  "pricing",
  "capability",
  "deprecation",
  "terms",
  "new_model",
] as const;

export type DriftWatchType = (typeof DRIFT_WATCH_TYPES)[number];

/** Per-project drift / new-model watch (Tier 2). */
export interface DriftWatchConfig {
  enabled: boolean;
  enabledAt?: Date;
  enabledBy?: ObjectId;
  types?: DriftWatchType[];
}

export const DEFAULT_DRIFT_WATCH_TYPES: DriftWatchType[] = [
  "economic",
  "pricing",
  "capability",
  "deprecation",
  "new_model",
];

/** The prompt version every Quick Compare and benchmark run in this project uses. */
export interface ProjectPinnedPrompt {
  templateId: ObjectId;
  version: number;
  pinnedAt: Date;
  pinnedBy: ObjectId;
}

export interface ProjectDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  /** Null for org-level projects (visible to entire organization). */
  teamId: ObjectId | null;
  name: string;
  description?: string;
  requirements: ProjectRequirements;
  visibility: ProjectVisibility;
  /** Lifecycle status; absent on legacy docs and treated as "active". */
  status?: ProjectStatus;
  createdBy: ObjectId;
  /**
   * Who answers for this project: decisions, drift alerts and approvals route to them.
   * Starts as the creator; transferable, and moved to an admin when the owner leaves the org.
   */
  ownerId?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
  pinnedPrompt?: ProjectPinnedPrompt;
}

// ── Input types ──────────────────────────────────────────────────────

export interface CreateProjectInput {
  /** Omit or null for org-level project (visible to entire organization). */
  teamId?: string | null;
  name: string;
  description?: string;
  /** Compliance and limits; defaults to a general task type. */
  requirements?: ProjectRequirements;
  visibility?: ProjectVisibility;
}

export interface UpdateProjectInput {
  name?: string;
  description?: string;
  requirements?: Partial<ProjectRequirements>;
  visibility?: ProjectVisibility;
  /** When visibility is "team", set to team id; otherwise set to null to clear. */
  teamId?: string | null;
  /** Project lifecycle status (archive / unarchive). */
  status?: ProjectStatus;
}

// ── Match result ─────────────────────────────────────────────────────

export interface ProjectMatchCriteria {
  taskType: boolean;
  performance: boolean;
  latency: boolean;
  budget: boolean;
  compliance: boolean;
  providers: boolean;
  deployment: boolean;
  contextWindow: boolean;
}

export interface ProjectMatchResult {
  modelId: string;
  modelName: string;
  providerName: string;
  fitScore: number;
  criteriaMet: ProjectMatchCriteria;
  pricing: { input1kTokens: number; output1kTokens: number; currency: string };
  contextWindow: number;
}

// ── Tier limits (projects per org) — sourced from billing TIER_LIMITS ─
// -1 means unlimited

export const TIER_PROJECT_LIMITS: Record<OrganizationPlan, number> = {
  free: TIER_LIMITS.free.maxProjects,
  starter: TIER_LIMITS.starter.maxProjects,
  growth: TIER_LIMITS.growth.maxProjects,
  business: TIER_LIMITS.business.maxProjects,
  enterprise: TIER_LIMITS.enterprise.maxProjects,
};

// ── Task type constants ──────────────────────────────────────────────

export const TASK_TYPES = [
  "chat",
  "code",
  "embedding",
  "vision",
  "summarization",
  "classification",
  "extraction",
  "translation",
  "reasoning",
  "multimodal",
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

// ── Error classes ────────────────────────────────────────────────────

export class ProjectNotFoundError extends Error {
  constructor(id: string) {
    super(`Project "${id}" not found`);
    this.name = "ProjectNotFoundError";
  }
}

export class ProjectNameConflictError extends Error {
  constructor(name: string) {
    super(`Project name "${name}" already exists in this scope`);
    this.name = "ProjectNameConflictError";
  }
}

export class ProjectLimitError extends Error {
  constructor(limit: number) {
    super(
      `Organization has reached the project limit (${limit}) for its current plan. Please upgrade to create more projects.`,
    );
    this.name = "ProjectLimitError";
  }
}

export class DatasetNotInProjectError extends Error {
  constructor() {
    super(
      "The selected dataset belongs to a different project. Choose a dataset from this project.",
    );
    this.name = "DatasetNotInProjectError";
  }
}

export class ProjectAcceptBenchmarkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectAcceptBenchmarkError";
  }
}

export class ProjectDriftWatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectDriftWatchError";
  }
}

export type ProjectDeleteBlockReason =
  | "active_benchmarks"
  | "monitoring_enabled";

/** Thrown when project deletion is blocked by the brief's deletion rules. */
export class ProjectDeleteBlockedError extends Error {
  constructor(public readonly reason: ProjectDeleteBlockReason) {
    super(
      reason === "active_benchmarks"
        ? "This project has running or queued benchmarks. Wait for them to finish or cancel them before deleting."
        : "This project has drift monitoring enabled. Disable monitoring before deleting.",
    );
    this.name = "ProjectDeleteBlockedError";
  }
}
