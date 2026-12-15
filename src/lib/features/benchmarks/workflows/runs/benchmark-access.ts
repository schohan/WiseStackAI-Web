import type { Db, ObjectId } from "mongodb";
import { SystemConfigService } from "../../../../modules/system-config/system-config.service";

export async function isBenchmarksEnabled(db: Db, orgId: ObjectId): Promise<boolean> {
  return new SystemConfigService(db).isFeatureEnabled(orgId, "enableCustomBenchmark");
}

export function benchmarksDisabledResponse(): Response {
  return new Response(
    JSON.stringify({
      error: "Benchmarks are not enabled for this organization",
      code: "FEATURE_DISABLED",
    }),
    {
      status: 403,
      headers: { "Content-Type": "application/json" },
    },
  );
}

/** Returns a 403 when the benchmarks release flag is off. */
export async function guardBenchmarksApi(
  db: Db,
  orgId: ObjectId,
): Promise<Response | null> {
  if (await isBenchmarksEnabled(db, orgId)) return null;
  return benchmarksDisabledResponse();
}
