import type { APIContext } from "astro";
import { requireDatasetAccess } from "../../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-access";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../../lib/middleware";
import { GoldenDatasetService } from "../../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import {
  DatasetFormatError,
  DatasetNotFoundError,
  DatasetVersionConflictError,
  type JsonValue,
} from "../../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** Labels one case of the dataset's current version: `{ expectedValue }` replaces its expected value and marks it reviewed. */
export async function PATCH({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "dataset.update");
  if (permCheck instanceof Response) return permCheck;
  const datasetAccess = await requireDatasetAccess(db, orgId, session.user.id, params.datasetId);
  if (datasetAccess) return datasetAccess;

  // Astro leaves route params percent-encoded; synthesized case ids contain ":".
  let caseId = "";
  try {
    caseId = decodeURIComponent(params.caseId ?? "");
  } catch {
    caseId = "";
  }
  if (!params.datasetId || !ObjectId.isValid(params.datasetId) || !caseId) {
    return jsonResponse({ error: "Invalid dataset or case ID", code: "VALIDATION_ERROR" }, 400);
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  if (!("expectedValue" in body)) {
    return jsonResponse({ error: "expectedValue is required", code: "VALIDATION_ERROR" }, 400);
  }

  const shownVersion = body.version;
  if (shownVersion !== undefined && !Number.isInteger(shownVersion)) {
    return jsonResponse({ error: "version must be a whole number", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const labelled = await new GoldenDatasetService(db, orgId).labelCase(
      new ObjectId(params.datasetId),
      caseId,
      body.expectedValue as JsonValue,
      { headers: request.headers, actorId: new ObjectId(session.user.id) },
      shownVersion as number | undefined,
    );
    return jsonResponse(labelled);
  } catch (err) {
    if (err instanceof DatasetNotFoundError) {
      return jsonResponse({ error: "That case is not in the dataset's current version.", code: "NOT_FOUND" }, 404);
    }
    if (err instanceof DatasetVersionConflictError) {
      return jsonResponse({ error: err.message, code: "VERSION_CONFLICT" }, 409);
    }
    if (err instanceof DatasetFormatError) return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
