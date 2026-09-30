import type { ObjectId } from "mongodb";

export const COMPLIANCE_POLICIES_COLLECTION = "compliancePolicies";
export const COMPLIANCE_FRAMEWORKS = ["HIPAA", "GDPR", "SOC2"] as const;

export type ComplianceFramework = (typeof COMPLIANCE_FRAMEWORKS)[number];
export type ComplianceDecision = "compliant" | "noncompliant" | "manual_review";

export interface CompliancePolicyDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  name: string;
  description?: string;
  frameworks: ComplianceFramework[];
  allowedRegions: string[];
  deniedRegions: string[];
  allowedProviders: string[];
  deniedProviders: string[];
  unknownBehavior: "manual_review";
  status: "active" | "inactive";
  createdBy: ObjectId;
  updatedBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface CompliancePolicyInput {
  name: string;
  description?: string;
  frameworks?: ComplianceFramework[];
  allowedRegions?: string[];
  deniedRegions?: string[];
  allowedProviders?: string[];
  deniedProviders?: string[];
  status?: "active" | "inactive";
}

export interface ComplianceEvaluation {
  decision: ComplianceDecision;
  reasons: string[];
  policyIds: string[];
  evaluatedAt: Date;
}

export class ComplianceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ComplianceValidationError";
  }
}

export class CompliancePolicyNotFoundError extends Error {
  constructor(id: string) {
    super(`Compliance policy "${id}" not found`);
    this.name = "CompliancePolicyNotFoundError";
  }
}

export class CompliancePolicyViolationError extends Error {
  constructor(
    public readonly evaluations: Record<string, ComplianceEvaluation>,
  ) {
    super("One or more model candidates require compliance review or are noncompliant");
    this.name = "CompliancePolicyViolationError";
  }
}
