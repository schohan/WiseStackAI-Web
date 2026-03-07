import type { ObjectId } from "mongodb";
import type { OrganizationPlan } from "../organization/organization.schema";

// ── Collection ───────────────────────────────────────────────────────

export const PRESETS_COLLECTION = "presets";

// ── Visibility ───────────────────────────────────────────────────────

export type PresetVisibility = "private" | "team" | "org";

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

export interface PresetDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  /** Null for org-level presets (visible to entire organization). */
  teamId: ObjectId | null;
  projectId?: ObjectId;
  name: string;
  description?: string;
  requirements: PresetRequirements;
  visibility: PresetVisibility;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

// ── Input types ──────────────────────────────────────────────────────

export interface CreatePresetInput {
  /** Omit or null for org-level preset (visible to entire organization). */
  teamId?: string | null;
  projectId?: string;
  name: string;
  description?: string;
  requirements: PresetRequirements;
  visibility?: PresetVisibility;
}

export interface UpdatePresetInput {
  name?: string;
  description?: string;
  requirements?: Partial<PresetRequirements>;
  visibility?: PresetVisibility;
  /** When visibility is "team", set to team id; otherwise set to null to clear. */
  teamId?: string | null;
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

// ── Tier limits (presets per org) ────────────────────────────────────
// -1 means unlimited

export const TIER_PRESET_LIMITS: Record<OrganizationPlan, number> = {
  free: 3,
  team: -1,
  platform: -1,
  enterprise: -1,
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

export class PresetLimitError extends Error {
  constructor(limit: number) {
    super(
      `Organization has reached the preset limit (${limit}) for its current plan. Please upgrade to create more presets.`,
    );
    this.name = "PresetLimitError";
  }
}
