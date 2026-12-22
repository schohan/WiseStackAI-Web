import type { APIContext } from "astro";
import { requireDatasetAccess } from "../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-access";
import { readTaskFields } from "../../../../../../lib/dataset-task-types";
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
  DatasetNameConflictError,
  DatasetInUseError,
  type UpdateDatasetInput,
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

export async function GET({ params, request }: APIContext): Promise<Response> {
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

  try {
    const service = new GoldenDatasetService(db, orgId);
    const dataset = await service.getDataset(datasetOid);

    if (!dataset) {
      return jsonResponse(
        { error: "Dataset not found", code: "DATASET_NOT_FOUND" },
        404,
      );
    }

    return jsonResponse({ dataset });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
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

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length === 0) {
      return jsonResponse(
        { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
        400,
      );
    }
  }

  const input: Record<string, unknown> = {};
  if (body.name !== undefined) input.name = (body.name as string).trim();
  if (body.description !== undefined) input.description = body.description;
  if (body.reviewStatus !== undefined) {
    if (body.reviewStatus !== "reviewed") {
      return jsonResponse(
        { error: "reviewStatus can only be set to reviewed", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.reviewStatus = "reviewed";
  }

  const taskFields = readTaskFields(body);
  if ("error" in taskFields) {
    return jsonResponse({ error: taskFields.error, code: "VALIDATION_ERROR" }, 400);
  }
  Object.assign(input, taskFields.value);

  if (Object.keys(input).length === 0) {
    return jsonResponse(
      { error: "No updatable fields provided", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new GoldenDatasetService(db, orgId);
    const updated = await service.updateDataset(
      datasetOid,
      input as UpdateDatasetInput,
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(updated);
  } catch (err) {
    if (err instanceof DatasetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof DatasetNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_NAME_CONFLICT" },
        409,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function DELETE({
  params,
  request,
}: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "dataset.delete",
  );
  if (permCheck instanceof Response) return permCheck;
  const datasetAccess = await requireDatasetAccess(db, orgId, session.user.id, params.datasetId);
  if (datasetAccess) return datasetAccess;

  const datasetOid = validateDatasetId(params.datasetId);
  if (datasetOid instanceof Response) return datasetOid;

  try {
    const service = new GoldenDatasetService(db, orgId);
    await service.deleteDataset(datasetOid, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof DatasetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof DatasetInUseError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_IN_USE", usage: err.usage },
        409,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
