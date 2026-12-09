import type { APIRoute } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { parseQuickCompareStatusCallback } from "../../../../../lib/modules/cross-service-contracts";
import { ContractValidationError } from "../../../../../lib/modules/cross-service-contracts/errors";
import { rejectUnlessInternalToken } from "../../../../../lib/features/benchmarks/workflows/runs/benchmark-callbacks";
import { QuickCompareService } from "../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.service";
import {
  QUICK_COMPARES_COLLECTION,
  type QuickCompareDocument,
} from "../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.schema";

export const prerender = false;

/**
 * Execution plane → control plane: a Quick Compare job's status, pushed through its durable
 * callback outbox (contracts/quick-compare-status-callback.schema.json). Any non-2xx answer is
 * retried, so only a callback that may succeed later gets one.
 */
export const POST: APIRoute = async ({ request, params }) => {
  const denied = rejectUnlessInternalToken(request);
  if (denied) return denied;
  const jobId = params.jobId;
  if (!jobId || !ObjectId.isValid(jobId)) return Response.json({ error: "not_found" }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  let callback;
  try {
    callback = parseQuickCompareStatusCallback(body);
  } catch (err) {
    if (err instanceof ContractValidationError) {
      return Response.json({ error: "schema_violation", contract: err.contract }, { status: 422 });
    }
    throw err;
  }
  if (callback.job_id !== jobId) {
    return Response.json({ error: "job_id_mismatch" }, { status: 422 });
  }

  const db = getMongoDb();
  const trialId = new ObjectId(jobId);
  const owner = await db
    .collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION)
    .findOne({ _id: trialId }, { projection: { organizationId: 1 } });
  if (!owner) return Response.json({ error: "not_found" }, { status: 404 });

  const service = new QuickCompareService(db, owner.organizationId, { viewerIsSuperadmin: true });
  const outcome = await service.applyStatusCallback(trialId, callback);
  if (outcome === "not_found") return Response.json({ error: "not_found" }, { status: 404 });
  // A run this match has not saved yet: retried until the rerun is saved.
  if (outcome === "early") return Response.json({ error: "run_not_current" }, { status: 409 });
  return Response.json({ ok: true, ...(outcome === "stale" ? { ignored: "earlier_run" } : {}) });
};
