import type { ObjectId } from "mongodb";
import type { WorkloadSources } from "../../../../find/workload-defaults";

export const WORKLOAD_PROFILES_COLLECTION = "workloadProfiles";
export const COST_METHODOLOGY_VERSION = "2026-09-01";

export type CostKind =
  | "projected"
  | "observed_test_run"
  | "platform_credits";
export type WorkloadProfileScope = "organization" | "team" | "project";
export type RequestPeriod = "day" | "month";
export type WorkloadScenarioName = "low" | "base" | "high";

export interface WorkloadScenario {
  requestsPerPeriod: number;
  requestPeriod: RequestPeriod;
  inputTokensPerRequest: number;
  outputTokensPerRequest: number;
  daysPerMonth: number;
}

export interface WorkloadScenarios {
  base: WorkloadScenario;
  low?: WorkloadScenario;
  high?: WorkloadScenario;
}

export interface NamedPlanningScenario {
  name: string;
  scenario: WorkloadScenario;
  source: "workload_profile" | "inline";
  workloadProfileId?: string;
}

export interface PricingSnapshot {
  modelId: string;
  providerId?: string;
  inputUsdPer1kTokens: number | null;
  outputUsdPer1kTokens: number | null;
  currency: string;
  capturedAt: Date;
  source: "model_registry";
}

export interface WorkloadProfileDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  scope: WorkloadProfileScope;
  teamId?: ObjectId;
  projectId?: ObjectId;
  name: string;
  scenarios: WorkloadScenarios;
  /** Where the base numbers came from. Absent on plans saved before it was recorded. */
  sources?: WorkloadSources;
  currency: string;
  assumptions: string[];
  pricingSnapshots: PricingSnapshot[];
  methodologyVersion: string;
  createdBy: ObjectId;
  updatedBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface UpsertWorkloadProfileInput {
  scope: WorkloadProfileScope;
  teamId?: string;
  projectId?: string;
  name: string;
  scenarios: WorkloadScenarios;
  sources?: WorkloadSources;
  currency?: string;
  assumptions?: string[];
}

export interface ModelPriceInput {
  inputUsdPer1kTokens: number | null | undefined;
  outputUsdPer1kTokens: number | null | undefined;
  currency?: string;
}

export interface ProjectedCost {
  kind: "projected";
  methodologyVersion: string;
  scenario: WorkloadScenarioName;
  currency: string;
  requestsPerMonth: number;
  inputTokensPerMonth: number;
  outputTokensPerMonth: number;
  projectedCostPerRequestUsd: number | null;
  projectedMonthlyCostUsd: number | null;
  projectedAnnualCostUsd: number | null;
  projectionUnavailableReason?: "missing_workload_profile";
  missingPriceData: Array<"input_tokens" | "output_tokens">;
  unsupportedExtras: string[];
  assumptions: string[];
}

export interface ObservedTestRunCost {
  kind: "observed_test_run";
  currency: string;
  observedTestRunCostUsd: number;
}

export interface PlatformCreditsCost {
  kind: "platform_credits";
  platformCredits: number;
}

export class WorkloadProfileValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkloadProfileValidationError";
  }
}
