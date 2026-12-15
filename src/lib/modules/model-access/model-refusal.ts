import { CompliancePolicyViolationError } from "../compliance/compliance.schema";
import { ModelsOutsideProjectRequirementsError } from "../projects/project-model-filter";
import { ModelsOutsideOrgAccessError } from "./model-access";

/**
 * A run refused because of its models: the org's model access lists, the project's compliance
 * requirements, or a compliance policy. Every route that starts runs answers these with a 400.
 */
export function modelRefusal(err: unknown): { error: string; code: string } | null {
  if (err instanceof ModelsOutsideOrgAccessError) return { error: err.message, code: "MODELS_OUTSIDE_ORG_ACCESS" };
  if (err instanceof ModelsOutsideProjectRequirementsError) {
    return { error: err.message, code: "MODELS_OUTSIDE_PROJECT_REQUIREMENTS" };
  }
  if (err instanceof CompliancePolicyViolationError) {
    return { error: err.message, code: "MODELS_OUTSIDE_COMPLIANCE_POLICY" };
  }
  return null;
}
