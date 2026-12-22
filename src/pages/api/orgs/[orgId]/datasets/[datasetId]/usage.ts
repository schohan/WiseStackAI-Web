import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { requireDatasetAccess } from "../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-access";
import { GoldenDatasetService } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** Benchmarks that use this dataset, with the version each runs. Any of them blocks a delete. */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const read = await requirePermission(db, session.user.id, orgId, "dataset.read");
  if (read instanceof Response) return read;
  const denied = await requireDatasetAccess(db, orgId, session.user.id, params.datasetId);
  if (denied) return denied;
  try {
    return json({ usage: await new GoldenDatasetService(db, orgId).usage(new ObjectId(params.datasetId)) });
  } catch (err) {
    logger.error({ err }, "request failed");
    return json({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
