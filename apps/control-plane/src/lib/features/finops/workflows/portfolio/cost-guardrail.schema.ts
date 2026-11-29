import type { ObjectId } from "mongodb";
import type { WorkloadProfileScope } from "./cost-projection.schema";

export const COST_GUARDRAIL_POLICIES_COLLECTION = "costGuardrailPolicies";
export const COST_GUARDRAIL_OVERRIDES_COLLECTION = "costGuardrailOverrides";

export type CostOptimizationStrategy =
  | "balanced"
  | "lowest_cost"
  | "highest_quality";

export interface CostGuardrailPolicyDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  scope: WorkloadProfileScope;
  teamId?: ObjectId;
  workspaceId?: ObjectId;
  maxProjectedMonthlyUsd?: number;
  maxCostPerRequestUsd?: number;
  preferredStrategy: CostOptimizationStrategy;
  createdBy: ObjectId;
  updatedBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface UpsertCostGuardrailPolicyInput {
  scope: WorkloadProfileScope;
  teamId?: string;
  workspaceId?: string;
  maxProjectedMonthlyUsd?: number;
  maxCostPerRequestUsd?: number;
  preferredStrategy: CostOptimizationStrategy;
}

export type GuardrailMetric =
  | "projected_monthly"
  | "cost_per_request";

export interface CostGuardrailWarning {
  metric: GuardrailMetric;
  actualUsd: number | null;
  limitUsd: number;
  message: string;
}

export interface CostGuardrailOverrideDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  policyId: ObjectId;
  teamId?: ObjectId;
  workspaceId?: ObjectId;
  selectionType: "recommendation" | "approval";
  resourceId: ObjectId;
  modelId: string;
  warnings: CostGuardrailWarning[];
  reason: string;
  actorId: ObjectId;
  createdAt: Date;
}

export class CostGuardrailValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CostGuardrailValidationError";
  }
}

export class CostGuardrailWarningError extends Error {
  constructor(
    public readonly warnings: CostGuardrailWarning[],
    public readonly policyId: string,
  ) {
    super("Selection exceeds the effective cost guardrail");
    this.name = "CostGuardrailWarningError";
  }
}
