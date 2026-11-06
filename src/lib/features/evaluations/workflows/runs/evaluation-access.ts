import type { Db, ObjectId } from "mongodb";
import { SystemConfigService } from "../../../../modules/system-config/system-config.service";

export async function isEvaluationsEnabled(db: Db, orgId: ObjectId): Promise<boolean> {
  return new SystemConfigService(db).isFeatureEnabled(orgId, "enableCustomEvaluation");
}

export function evaluationsDisabledResponse(): Response {
  return new Response(
    JSON.stringify({
      error: "Evaluations are not enabled for this organization",
      code: "FEATURE_DISABLED",
    }),
    {
      status: 403,
      headers: { "Content-Type": "application/json" },
    },
  );
}

/** Returns a 403 when the evaluations release flag is off. */
export async function guardEvaluationsApi(
  db: Db,
  orgId: ObjectId,
): Promise<Response | null> {
  if (await isEvaluationsEnabled(db, orgId)) return null;
  return evaluationsDisabledResponse();
}
