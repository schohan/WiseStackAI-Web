import { GoldenDatasetRepository } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.repository";
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { fileStorage } from "../../../../../../lib/config";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { generationAllowance } from "../../../../../../lib/modules/ai-defaults/ai-defaults";
import { requireDatasetAccess } from "../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-access";
import { getPiiPolicy } from "../../../../../../lib/features/golden-datasets/workflows/datasets/pii-policy";
import { GoldenSynthesisJobRepository } from "../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis-job.repository";
import { IMAGES_NEED_SCAN_MESSAGE } from "../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/**
 * The caller's unfinished image batches for this dataset, and what a new one may do: the credits
 * it can spend, the largest file, and why images can't be used at all (null when they can).
 */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "dataset.create");
  if (permCheck instanceof Response) return permCheck;
  const denied = await requireDatasetAccess(db, orgId, session.user.id, params.datasetId);
  if (denied) return denied;
  try {
    const dataset = await new GoldenDatasetRepository(db, orgId).findById(new ObjectId(params.datasetId));
    const [jobIds, allowance, policy] = await Promise.all([
      new GoldenSynthesisJobRepository(db, orgId).listImageBatches(new ObjectId(params.datasetId), new ObjectId(session.user.id)),
      generationAllowance(db, orgId, { userId: new ObjectId(session.user.id), projectId: dataset?.projectId }),
      getPiiPolicy(db, orgId),
    ]);
    return json({
      jobIds: jobIds.map(String),
      allowance,
      maxFileSizeBytes: fileStorage.maxFileSizeBytes,
      blocked: policy.requireCleanScan ? IMAGES_NEED_SCAN_MESSAGE : null,
    });
  } catch (err) {
    logger.error({ err }, "request failed");
    return json({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
