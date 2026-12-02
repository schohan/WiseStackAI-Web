import type { ObjectId } from "mongodb";
import { TIER_LIMITS } from "../../features/billing/workflows/accounts/billing.schema";
import type { OrganizationPlan } from "../organization/organization.schema";
import type { RecommendationTier } from "../recommendation-engine/recommendation.schema";

// ── Collection ───────────────────────────────────────────────────────

export const PRESETS_COLLECTION = "presets";

// ── Visibility ───────────────────────────────────────────────────────

export type PresetVisibility = "private" | "team" | "org";

/** Distinguishes scenario workspaces from legacy requirement-only presets. */
export type PresetKind = "workspace" | "requirements_profile";

// ── Workspace lifecycle status ───────────────────────────────────────

/** Lifecycle status for a workspace (scenario preset). Absent docs are treated as "active". */
export type WorkspaceStatus = "active" | "archived";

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

export interface PresetRequirements {
  taskType: string;
  minPerformance?: PerformanceThresholds;
  maxLatency?: LatencyThresholds;
  maxBudget?: BudgetThresholds;
  compliance?: ComplianceRequirements;
  providers?: ProviderPreferences;
  deployment?: DeploymentConstraints;
  minContextWindow?: number;
}

// ── Document ─────────────────────────────────────────────────────────

/** Golden dataset designated as the canonical validation suite for this preset (optional). */
export interface CanonicalDatasetLink {
  datasetId: ObjectId;
  datasetVersion: number;
  linkedAt: Date;
  linkedBy: ObjectId;
}

/** Model promoted from a completed benchmark (“current approved model”) for this preset. */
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

/** Per-preset drift / new-model watch (Tier 2). */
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

/** The prompt version every Quick Compare and benchmark run in this workspace uses. */
export interface WorkspacePinnedPrompt {
  templateId: ObjectId;
  version: number;
  pinnedAt: Date;
  pinnedBy: ObjectId;
}

export interface PresetDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  /** Null for org-level presets (visible to entire organization). */
  teamId: ObjectId | null;
  projectId?: ObjectId;
  /** `workspace` = project container; `requirements_profile` = legacy requirement preset. */
  presetKind?: PresetKind;
  name: string;
  description?: string;
  requirements: PresetRequirements;
  visibility: PresetVisibility;
  /** Lifecycle status; absent on legacy docs and treated as "active". */
  status?: WorkspaceStatus;
  createdBy: ObjectId;
  /**
   * Who answers for this workspace: decisions, drift alerts and approvals route to them.
   * Starts as the creator; transferable, and moved to an admin when the owner leaves the org.
   */
  ownerId?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
  pinnedPrompt?: WorkspacePinnedPrompt;
  /** Benchmark scenario this workspace tests (`benchmarkScenarios.id`). New benchmarks here copy it. */
  scenarioId?: string;
}

// ── Input types ──────────────────────────────────────────────────────

export interface CreatePresetInput {
  /** Omit or null for org-level preset (visible to entire organization). */
  teamId?: string | null;
  projectId?: string;
  presetKind?: PresetKind;
  name: string;
  description?: string;
  /** Required for requirements_profile; optional for workspace (defaults internally). */
  requirements?: PresetRequirements;
  visibility?: PresetVisibility;
  /** Benchmark scenario id; workspaces only. */
  scenarioId?: string;
}

export interface UpdatePresetInput {
  name?: string;
  description?: string;
  requirements?: Partial<PresetRequirements>;
  visibility?: PresetVisibility;
  /** When visibility is "team", set to team id; otherwise set to null to clear. */
  teamId?: string | null;
  /** Workspace lifecycle status (archive / unarchive). */
  status?: WorkspaceStatus;
  /** Benchmark scenario id, or null to clear. */
  scenarioId?: string | null;
}

// ── Match result ─────────────────────────────────────────────────────

export interface PresetMatchCriteria {
  taskType: boolean;
  performance: boolean;
  latency: boolean;
  budget: boolean;
  compliance: boolean;
  providers: boolean;
  deployment: boolean;
  contextWindow: boolean;
}

export interface PresetMatchResult {
  modelId: string;
  modelName: string;
  providerName: string;
  fitScore: number;
  criteriaMet: PresetMatchCriteria;
  pricing: { input1kTokens: number; output1kTokens: number; currency: string };
  contextWindow: number;
}

// ── Tier limits (workspaces per org) — sourced from billing TIER_LIMITS ─
// -1 means unlimited

export const TIER_WORKSPACE_LIMITS: Record<OrganizationPlan, number> = {
  free: TIER_LIMITS.free.maxWorkspaces,
  starter: TIER_LIMITS.starter.maxWorkspaces,
  growth: TIER_LIMITS.growth.maxWorkspaces,
  business: TIER_LIMITS.business.maxWorkspaces,
  enterprise: TIER_LIMITS.enterprise.maxWorkspaces,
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

export class PresetNotFoundError extends Error {
  constructor(id: string) {
    super(`Preset "${id}" not found`);
    this.name = "PresetNotFoundError";
  }
}

export class PresetNameConflictError extends Error {
  constructor(name: string) {
    super(`Preset name "${name}" already exists in this scope`);
    this.name = "PresetNameConflictError";
  }
}

export class WorkspaceLimitError extends Error {
  constructor(limit: number) {
    super(
      `Organization has reached the workspace limit (${limit}) for its current plan. Please upgrade to create more workspaces.`,
    );
    this.name = "WorkspaceLimitError";
  }
}

export class PresetDatasetTeamMismatchError extends Error {
  constructor() {
    super(
      "The selected dataset belongs to a different team than this preset. Choose a dataset from the same team, or use an org-wide preset.",
    );
    this.name = "PresetDatasetTeamMismatchError";
  }
}

export class PresetAcceptBenchmarkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PresetAcceptBenchmarkError";
  }
}

export class PresetDriftWatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PresetDriftWatchError";
  }
}

export type WorkspaceDeleteBlockReason =
  | "active_benchmarks"
  | "monitoring_enabled";

/** Thrown when workspace deletion is blocked by the brief's deletion rules. */
export class WorkspaceDeleteBlockedError extends Error {
  constructor(public readonly reason: WorkspaceDeleteBlockReason) {
    super(
      reason === "active_benchmarks"
        ? "This workspace has running or queued benchmarks. Wait for them to finish or cancel them before deleting."
        : "This workspace has drift monitoring enabled. Disable monitoring before deleting.",
    );
    this.name = "WorkspaceDeleteBlockedError";
  }
}
