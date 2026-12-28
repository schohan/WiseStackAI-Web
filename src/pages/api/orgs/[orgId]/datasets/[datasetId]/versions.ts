import { creditRefusal } from "../../../../../../lib/features/billing/workflows/accounts/credit-refusal";
import type { APIContext } from "astro";
import { requireDatasetAccess } from "../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-access";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { GoldenDatasetService } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import { readImportRequest } from "../../../../../../lib/features/golden-datasets/workflows/datasets/import-request";
import {
  DatasetNotFoundError,
  DatasetVersionConflictError,
  DatasetStorageLimitError,
  DatasetFormatError,
} from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function validateDatasetId(
  datasetId: string | undefined,
): Response | ObjectId {
  if (!datasetId || !ObjectId.isValid(datasetId)) {
    return jsonResponse(
      { error: "Invalid dataset ID", code: "INVALID_DATASET_ID" },
      400,
    );
  }
  return new ObjectId(datasetId);
}

export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "dataset.read",
  );
  if (permCheck instanceof Response) return permCheck;
  const datasetAccess = await requireDatasetAccess(db, orgId, session.user.id, params.datasetId);
  if (datasetAccess) return datasetAccess;

  const datasetOid = validateDatasetId(params.datasetId);
  if (datasetOid instanceof Response) return datasetOid;

  const versionParam = url.searchParams.get("version");
  const version = versionParam ? parseInt(versionParam, 10) : null;

  if (version === null || isNaN(version) || version < 1) {
    return jsonResponse(
      { error: "version query param must be a positive integer", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const skip = Math.max(0, parseInt(url.searchParams.get("skip") ?? "0", 10) || 0);
  const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") ?? "50", 10) || 50));

  try {
    const service = new GoldenDatasetService(db, orgId);
    const result = await service.getVersionSamples(
      datasetOid,
      version,
      skip,
      limit,
      (url.searchParams.get("q") ?? "").slice(0, 200),
    );

    return jsonResponse(result);
  } catch (err) {
    if (err instanceof DatasetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_NOT_FOUND" },
        404,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "dataset.update",
  );
  if (permCheck instanceof Response) return permCheck;
  const datasetAccess = await requireDatasetAccess(db, orgId, session.user.id, params.datasetId);
  if (datasetAccess) return datasetAccess;

  const datasetOid = validateDatasetId(params.datasetId);
  if (datasetOid instanceof Response) return datasetOid;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const upload = readImportRequest(body);
  if ("error" in upload) {
    return jsonResponse({ error: upload.error, code: "VALIDATION_ERROR" }, 400);
  }

  // The version the person was replacing, so a file never silently replaces a version they haven't seen.
  const baseVersion = body.baseVersion;
  if (baseVersion !== undefined && !(Number.isInteger(baseVersion) && (baseVersion as number) >= 0)) {
    return jsonResponse({ error: "baseVersion must be a whole number", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const samples = GoldenDatasetService.parseSamples(upload.data, upload.format, upload.source);

    const service = new GoldenDatasetService(db, orgId);
    const dataset = await service.createVersion(
      datasetOid,
      samples,
      upload.format === "jsonl" ? "json" : upload.format,
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
      baseVersion === undefined ? {} : { baseVersion: baseVersion as number },
    );

    return jsonResponse(dataset, 201);
  } catch (err) {
    if (err instanceof DatasetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof DatasetVersionConflictError) {
      return jsonResponse({ error: err.message, code: "VERSION_CONFLICT", currentVersion: err.currentVersion }, 409);
    }
    if (err instanceof DatasetFormatError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_FORMAT_ERROR" },
        400,
      );
    }
    const noCredits = creditRefusal(err);
    if (noCredits) return jsonResponse(noCredits, 402);
    if (err instanceof DatasetStorageLimitError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_STORAGE_LIMIT" },
        403,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
