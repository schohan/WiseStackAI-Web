import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { fileStorage } from "../../../../../lib/config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
} from "../../../../../lib/middleware";
import {
  DocumentUploadError,
  SynthesisJobInvalidStateError,
} from "../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import { GoldenSynthesisService } from "../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service";
import { logger } from "../../../../../lib/shared/logger";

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

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data")) {
    return jsonResponse(
      { error: "Expected multipart/form-data", code: "VALIDATION_ERROR" },
      400,
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: "Invalid form data", code: "INVALID_BODY" }, 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonResponse({ error: "file field is required", code: "VALIDATION_ERROR" }, 400);
  }

  if (file.size > fileStorage.maxFileSizeBytes) {
    return jsonResponse(
      {
        error: `it is larger than ${Math.floor(fileStorage.maxFileSizeBytes / (1024 * 1024))} MB.`,
        code: "FILE_TOO_LARGE",
      },
      400,
    );
  }

  const teamIdResult = await resolveTeamIdForRequest(
    db,
    request,
    orgId,
    session.user.id,
    typeof formData.get("teamId") === "string" ? (formData.get("teamId") as string) : null,
  );
  if (teamIdResult instanceof Response) return teamIdResult;

  try {
    const service = new GoldenSynthesisService(db, orgId);
    const buffer = Buffer.from(await file.arrayBuffer());
    const doc = await service.uploadDocument(
      {
        teamId: teamIdResult,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        data: buffer,
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(
      {
        documentId: doc._id.toString(),
        originalName: doc.originalName,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        status: doc.status,
      },
      201,
    );
  } catch (err) {
    if (err instanceof DocumentUploadError) {
      return jsonResponse({ error: err.message, code: "DOCUMENT_UPLOAD_ERROR" }, 400);
    }
    if (err instanceof SynthesisJobInvalidStateError) {
      return jsonResponse({ error: err.message, code: "FEATURE_DISABLED" }, 403);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
