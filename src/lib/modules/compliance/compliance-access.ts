import type { Db, ObjectId } from "mongodb";
import { SystemConfigService } from "../system-config/system-config.service";

export async function getComplianceAccess(db: Db, orgId: ObjectId): Promise<{
  policiesEnabled: boolean;
  dashboardEnabled: boolean;
}> {
  const flags = await new SystemConfigService(db).getFeatureFlagsForOrg(orgId);
  return {
    policiesEnabled: flags.enableCompliancePolicies === true,
    dashboardEnabled: flags.enableComplianceDashboard === true,
  };
}

export function complianceFeatureResponse(): Response {
  return Response.json(
    { error: "Compliance governance is not enabled for this organization", code: "FEATURE_DISABLED" },
    { status: 403 },
  );
}
