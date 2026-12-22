import type { APIContext } from "astro";
import { projectOwnerId } from "../../../../../../lib/modules/projects/project-owner";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../../lib/middleware";
import { ProjectService } from "../../../../../../lib/modules/projects/project.service";
import {
  ProjectNameConflictError,
  ProjectNotFoundError,
  ProjectLimitError,
} from "../../../../../../lib/modules/projects/project.schema";
import { logger } from "../../../../../../lib/shared/logger";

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
    "project.create",
  );
  if (permCheck instanceof Response) return permCheck;

  const { projectId } = params;
  if (!projectId || !ObjectId.isValid(projectId)) {
    return jsonResponse(
      { error: "Invalid project ID", code: "INVALID_PROJECT_ID" },
      400,
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  if (typeof body.name !== "string" || body.name.trim().length === 0) {
    return jsonResponse(
      { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new ProjectService(db, orgId);
    const projectOid = new ObjectId(projectId);
    const project = await service.getProject(projectOid);
    if (!project) {
      return jsonResponse(
        { error: "Project not found", code: "PROJECT_NOT_FOUND" },
        404,
      );
    }
    const superadminUserIds = await getSuperadminUserIds(db);
    const currentUserOid = new ObjectId(session.user.id);
    const isSuperadmin = superadminUserIds.some((id) =>
      id.equals(currentUserOid),
    );
    const createdBySuperadmin = superadminUserIds.some((id) =>
      id.equals(project.createdBy),
    );
    if (!isSuperadmin && createdBySuperadmin) {
      return jsonResponse(
        { error: "Project not found", code: "PROJECT_NOT_FOUND" },
        404,
      );
    }
    const isOwner = projectOwnerId(project).equals(currentUserOid);
    if (!isOwner && project.visibility === "private") {
      return jsonResponse(
        { error: "Project not found", code: "PROJECT_NOT_FOUND" },
        404,
      );
    }
    const cloned = await service.cloneProject(
      projectOid,
      (body.name as string).trim(),
      {
        headers: request.headers,
        actorId: currentUserOid,
      },
    );

    return jsonResponse(cloned, 201);
  } catch (err) {
    if (err instanceof ProjectNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PROJECT_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof ProjectNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "PROJECT_NAME_CONFLICT" },
        409,
      );
    }
    if (err instanceof ProjectLimitError) {
      return jsonResponse(
        { error: err.message, code: "PROJECT_LIMIT_REACHED" },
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
