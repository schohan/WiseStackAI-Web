import { creditRefusal } from "../../../../../../lib/features/billing/workflows/accounts/credit-refusal";
import type { APIContext } from "astro";
import { requireDatasetAccess } from "../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-access";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { AUTH_COLLECTIONS } from "../../../../../../lib/modules/auth/auth.schema";
import { GoldenDatasetService } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import {
  DatasetFormatError,
  DatasetNotFoundError,
  DatasetStorageLimitError,
  DatasetVersionConflictError,
} from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
import { getPiiPolicy } from "../../../../../../lib/features/golden-datasets/workflows/datasets/pii-policy";
import { PII_TYPE_LABELS, type DatasetPiiScan } from "../../../../../../lib/features/golden-datasets/workflows/datasets/pii-scan";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

function errorResponse(err: unknown): Response {
  if (err instanceof DatasetNotFoundError) return json({ error: err.message, code: "NOT_FOUND" }, 404);
  if (err instanceof DatasetFormatError) return json({ error: err.message, code: "VALIDATION_ERROR" }, 400);
  if (err instanceof DatasetVersionConflictError) return json({ error: err.message, code: "VERSION_CONFLICT" }, 409);
  const noCredits = creditRefusal(err);
  if (noCredits) return json(noCredits, 402);
  if (err instanceof DatasetStorageLimitError) return json({ error: err.message, code: "STORAGE_LIMIT" }, 403);
  return json({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
}

/**
 * The current (or `?version=`) version's PII scan: status, totals by type, and findings by case
 * and field. Matched text is never stored, so it is never returned.
 */
export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const read = await requirePermission(db, session.user.id, orgId, "dataset.read");
  if (read instanceof Response) return read;
  if (!params.datasetId || !ObjectId.isValid(params.datasetId)) return json({ error: "Invalid dataset ID", code: "VALIDATION_ERROR" }, 400);
  const datasetAccess = await requireDatasetAccess(db, orgId, session.user.id, params.datasetId);
  if (datasetAccess) return datasetAccess;
  const versionParam = url.searchParams.get("version");
  const version = versionParam ? Number.parseInt(versionParam, 10) : undefined;
  if (version !== undefined && (!Number.isInteger(version) || version < 1)) {
    return json({ error: "version must be a positive integer", code: "VALIDATION_ERROR" }, 400);
  }
  try {
    const { version: versionDoc, scan } = await new GoldenDatasetService(db, orgId).currentPiiScan(new ObjectId(params.datasetId), version);
    const update = await requirePermission(db, session.user.id, orgId, "dataset.update");
    return json({
      version: versionDoc.version,
      scan: await present(db, scan),
      labels: PII_TYPE_LABELS,
      policy: await getPiiPolicy(db, orgId),
      canAct: !(update instanceof Response),
    });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Body: { action: "mask" | "exclude" } (each makes a new version) or { action: "acknowledge", justification }. */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const update = await requirePermission(db, session.user.id, orgId, "dataset.update");
  if (update instanceof Response) return update;
  if (!params.datasetId || !ObjectId.isValid(params.datasetId)) return json({ error: "Invalid dataset ID", code: "VALIDATION_ERROR" }, 400);
  const datasetAccess = await requireDatasetAccess(db, orgId, session.user.id, params.datasetId);
  if (datasetAccess) return datasetAccess;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  const service = new GoldenDatasetService(db, orgId);
  const id = new ObjectId(params.datasetId);
  const ctx = { actorId: new ObjectId(session.user.id), headers: request.headers };
  try {
    if (body.action === "mask") return json({ currentVersion: (await service.maskPii(id, ctx)).currentVersion });
    if (body.action === "exclude") return json({ currentVersion: (await service.excludePiiCases(id, ctx)).currentVersion });
    if (body.action === "acknowledge") {
      if (typeof body.justification !== "string") return json({ error: "Add a justification", code: "VALIDATION_ERROR" }, 400);
      return json({ scan: await present(db, await service.acknowledgePii(id, body.justification, ctx)) });
    }
    return json({ error: 'action must be "mask", "exclude" or "acknowledge"', code: "VALIDATION_ERROR" }, 400);
  } catch (err) {
    return errorResponse(err);
  }
}

async function present(db: ReturnType<typeof getMongoDb>, scan: DatasetPiiScan) {
  let acknowledgedBy: string | null = null;
  if (scan.acknowledged) {
    const user = await db
      .collection<{ _id: ObjectId; name?: string; email?: string }>(AUTH_COLLECTIONS.users)
      .findOne({ _id: scan.acknowledged.by }, { projection: { name: 1, email: 1 } });
    acknowledgedBy = user?.name || user?.email || "Former member";
  }
  return {
    status: scan.status,
    scannedAt: scan.scannedAt,
    totals: scan.totals,
    casesAffected: scan.casesAffected,
    findings: scan.findings,
    truncated: Boolean(scan.truncated),
    derivedFrom: scan.derivedFrom ?? null,
    acknowledged: scan.acknowledged
      ? { by: acknowledgedBy, at: scan.acknowledged.at, justification: scan.acknowledged.justification }
      : null,
  };
}
