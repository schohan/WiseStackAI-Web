import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../../lib/middleware";
import { PresetService } from "../../../../../../lib/modules/presets/preset.service";
import {
  PresetNotFoundError,
  PresetDatasetTeamMismatchError,
  PresetAcceptEvaluationError,
} from "../../../../../../lib/modules/presets/preset.schema";
import { DatasetNotFoundError } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function PUT({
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
    "preset.update",
  );
  if (permCheck instanceof Response) return permCheck;

  const { presetId } = params;
  if (!presetId || !ObjectId.isValid(presetId)) {
    return jsonResponse(
      { error: "Invalid preset ID", code: "INVALID_PRESET_ID" },
      400,
    );
  }

  const presetOid = new ObjectId(presetId);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const unlink = body.datasetId === null;
  if (!unlink) {
    if (typeof body.datasetId !== "string" || !ObjectId.isValid(body.datasetId)) {
      return jsonResponse(
        {
          error: "datasetId must be a valid ObjectId or null to unlink",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }
    if (typeof body.datasetVersion !== "number" || body.datasetVersion < 1) {
      return jsonResponse(
        {
          error: "datasetVersion must be a positive number when linking",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }
  }

  try {
    const service = new PresetService(db, orgId);
    const existing = await service.getPreset(presetOid);
    if (existing) {
      const superadminUserIds = await getSuperadminUserIds(db);
      const currentUserOid = new ObjectId(session.user.id);
      const isSuperadmin = superadminUserIds.some((id) =>
        id.equals(currentUserOid),
      );
      const createdBySuperadmin = superadminUserIds.some((id) =>
        id.equals(existing.createdBy),
      );
      if (!isSuperadmin && createdBySuperadmin) {
        return jsonResponse(
          { error: "Preset not found", code: "PRESET_NOT_FOUND" },
          404,
        );
      }
      const isCreator = existing.createdBy.equals(currentUserOid);
      if (!isCreator && existing.visibility === "private") {
        return jsonResponse(
          { error: "Preset not found", code: "PRESET_NOT_FOUND" },
          404,
        );
      }
    }

    const updated = await service.linkCanonicalDataset(
      presetOid,
      unlink
        ? null
        : {
            datasetId: body.datasetId as string,
            datasetVersion: body.datasetVersion as number,
          },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(updated);
  } catch (err) {
    if (err instanceof PresetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof DatasetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof PresetDatasetTeamMismatchError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_TEAM_MISMATCH" },
        409,
      );
    }
    if (err instanceof PresetAcceptEvaluationError) {
      return jsonResponse(
        { error: err.message, code: "VALIDATION_ERROR" },
        400,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
