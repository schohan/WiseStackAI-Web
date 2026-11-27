import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { GoldenDatasetService } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import {
  DatasetNotFoundError,
  DatasetStorageLimitError,
  DatasetFormatError,
} from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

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
    );

    return jsonResponse(result);
  } catch (err) {
    if (err instanceof DatasetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_NOT_FOUND" },
        404,
      );
    }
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

  if (body.format !== "json" && body.format !== "csv") {
    return jsonResponse(
      { error: "format must be 'json' or 'csv'", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (!body.samples || !Array.isArray(body.samples)) {
    return jsonResponse(
      { error: "samples must be an array", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const samples = GoldenDatasetService.parseSamples(
      body.samples,
      body.format as "json" | "csv",
    );

    const service = new GoldenDatasetService(db, orgId);
    const dataset = await service.createVersion(
      datasetOid,
      samples,
      body.format as "json" | "csv",
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(dataset, 201);
  } catch (err) {
    if (err instanceof DatasetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof DatasetFormatError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_FORMAT_ERROR" },
        400,
      );
    }
    if (err instanceof DatasetStorageLimitError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_STORAGE_LIMIT" },
        403,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
