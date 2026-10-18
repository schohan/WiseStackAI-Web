import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
} from "../../../../../lib/middleware";
import { GoldenDatasetService } from "../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import {
  DatasetFormatError,
  DatasetLimitError,
  DatasetNameConflictError,
  DatasetStorageLimitError,
  SampleAlreadyImportedError,
} from "../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
import { isValidSampleId } from "../../../../../lib/features/golden-datasets/workflows/datasets/sample-catalog";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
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
    "dataset.create",
  );
  if (permCheck instanceof Response) return permCheck;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const sampleId =
    typeof body.sampleId === "string" ? body.sampleId.trim() : "";
  if (!sampleId || !isValidSampleId(sampleId)) {
    return jsonResponse(
      { error: "sampleId must be a known scenario sample id", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const bodyTeamId =
    typeof body.teamId === "string" && body.teamId.trim() !== "" ? body.teamId : null;
  const teamIdResult = await resolveTeamIdForRequest(
    db,
    request,
    orgId,
    session.user.id,
    bodyTeamId,
  );
  if (teamIdResult instanceof Response) return teamIdResult;

  if (
    body.projectId !== undefined &&
    body.projectId !== null &&
    (typeof body.projectId !== "string" || !ObjectId.isValid(body.projectId))
  ) {
    return jsonResponse(
      { error: "projectId must be a valid ObjectId", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new GoldenDatasetService(db, orgId);
    const dataset = await service.importSample(
      {
        sampleId,
        teamId: teamIdResult.toString(),
        projectId: body.projectId as string | undefined,
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(dataset, 201);
  } catch (err) {
    if (err instanceof SampleAlreadyImportedError) {
      return jsonResponse(
        { error: err.message, code: "SAMPLE_ALREADY_IMPORTED" },
        409,
      );
    }
    if (err instanceof DatasetFormatError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_FORMAT_ERROR" },
        400,
      );
    }
    if (err instanceof DatasetNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_NAME_CONFLICT" },
        409,
      );
    }
    if (err instanceof DatasetLimitError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_LIMIT_REACHED" },
        403,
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
