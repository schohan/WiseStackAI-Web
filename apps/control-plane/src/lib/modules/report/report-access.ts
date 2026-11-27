import type { Db, ObjectId } from "mongodb";
import { SystemConfigService } from "../system-config/system-config.service";

export async function enterpriseReportsEnabled(
  db: Db,
  orgId: ObjectId,
): Promise<boolean> {
  return new SystemConfigService(db).isFeatureEnabled(
    orgId,
    "enableEnterpriseReports",
  );
}

export function reportFeatureResponse(): Response {
  return Response.json(
    {
      error: "Enterprise reports are not enabled for this organization",
      code: "FEATURE_DISABLED",
    },
    { status: 403 },
  );
}
