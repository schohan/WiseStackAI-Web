import type { APIContext } from "astro";
import { projectOwnerId } from "../../../../../lib/modules/projects/project-owner";
import { ObjectId, type Db } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { AUTH_COLLECTIONS } from "../../../../../lib/modules/auth/auth.schema";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../lib/middleware";
import { userIsOrgAdmin } from "../../../../../lib/team-context";
import { ProjectService } from "../../../../../lib/modules/projects/project.service";
import type { ComplianceRequirements } from "../../../../../lib/modules/projects/project.schema";
import { TEAMS_COLLECTION, type TeamDocument } from "../../../../../lib/modules/teams/team.schema";
import { findAccessibleProject } from "../../../../../lib/modules/projects/project-access";
import {
  ProjectNameConflictError,
  ProjectNotFoundError,
  ProjectDeleteBlockedError,
} from "../../../../../lib/modules/projects/project.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

async function loadCreator(
  db: Db,
  userId: ObjectId,
): Promise<{ name: string | null; email: string | null } | undefined> {
  const user = await db.collection(AUTH_COLLECTIONS.users).findOne(
    { _id: userId },
    { projection: { name: 1, email: 1 } },
  );
  if (!user) return undefined;
  const name = typeof user.name === "string" ? user.name.trim() : "";
  const email = typeof user.email === "string" ? user.email.trim() : "";
  if (!name && !email) return undefined;
  return { name: name || null, email: email || null };
}

/** Owner, organization admin, or superadmin may change, archive, or delete a project. */
async function canGovernProject(
  db: Db,
  orgId: ObjectId,
  userId: ObjectId,
  ownerId: ObjectId,
): Promise<boolean> {
  if (ownerId.equals(userId)) return true;
  if (await userIsOrgAdmin(db, userId, orgId)) return true;
  const superadminIds = await getSuperadminUserIds(db);
  return superadminIds.some((id) => id.equals(userId));
}

function governanceDenied(): Response {
  return jsonResponse(
    {
      error: "Only the project owner or an organization admin can change this project.",
      code: "FORBIDDEN",
    },
    403,
  );
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function validateProjectId(
  projectId: string | undefined,
): Response | ObjectId {
  if (!projectId || !ObjectId.isValid(projectId)) {
    return jsonResponse(
      { error: "Invalid project ID", code: "INVALID_PROJECT_ID" },
      400,
    );
  }
  return new ObjectId(projectId);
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
    "project.read",
  );
  if (permCheck instanceof Response) return permCheck;

  const projectOid = validateProjectId(params.projectId);
  if (projectOid instanceof Response) return projectOid;

  try {
    const service = new ProjectService(db, orgId);
    const project = await findAccessibleProject(db, orgId, new ObjectId(session.user.id), projectOid);
    if (!project) {
      return jsonResponse(
        { error: "Project not found", code: "PROJECT_NOT_FOUND" },
        404,
      );
    }
    const createdByOid = project.createdBy;

    const matches = await service.matchProjectToModels(projectOid);
    const creator = await loadCreator(db, createdByOid);
    const ownerId = projectOwnerId(project as { ownerId?: ObjectId; createdBy: ObjectId });
    const owner = ownerId.equals(createdByOid) ? creator : await loadCreator(db, ownerId);
    const team = project.teamId
      ? await db.collection<TeamDocument>(TEAMS_COLLECTION).findOne({ _id: project.teamId, organizationId: orgId }, { projection: { name: 1 } })
      : null;

    return jsonResponse({
      project: {
        ...project,
        ...(creator ? { creator } : {}),
        ownerId: ownerId.toString(),
        ...(owner ? { owner } : {}),
        ...(team ? { teamName: team.name } : {}),
      },
      matches,
    });
  } catch (err) {
    logger.error({ err }, "[projects/get] request failed");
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
    "project.update",
  );
  if (permCheck instanceof Response) return permCheck;

  const projectOid = validateProjectId(params.projectId);
  if (projectOid instanceof Response) return projectOid;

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

  if (
    body.visibility !== undefined &&
    body.visibility !== "private" &&
    body.visibility !== "team" &&
    body.visibility !== "org"
  ) {
    return jsonResponse(
      {
        error: "visibility must be 'private', 'team', or 'org'",
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  if (
    body.status !== undefined &&
    body.status !== "active" &&
    body.status !== "archived"
  ) {
    return jsonResponse(
      {
        error: "status must be 'active' or 'archived'",
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  const input: Record<string, unknown> = {};
  if (body.name !== undefined) input.name = (body.name as string).trim();
  if (body.description !== undefined) input.description = body.description;
  if (body.requirements !== undefined) {
    // Only compliance is edited here; it decides which models the project may use (filter layer 2).
    const compliance = readComplianceRequirements(body.requirements);
    if (compliance instanceof Response) return compliance;
    input.requirements = { compliance };
  }
  if (body.visibility !== undefined) input.visibility = body.visibility;
  if (body.teamId !== undefined) {
    input.teamId =
      body.teamId === null || body.teamId === ""
        ? null
        : (body.teamId as string);
  }
  if (body.status !== undefined) {
    input.status = body.status;
  }

  if (Object.keys(input).length === 0) {
    return jsonResponse(
      { error: "No updatable fields provided", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new ProjectService(db, orgId);
    const existing = await service.getProject(projectOid);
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
          { error: "Project not found", code: "PROJECT_NOT_FOUND" },
          404,
        );
      }
      const isOwner = projectOwnerId(existing).equals(currentUserOid);
      if (!isOwner && existing.visibility === "private") {
        return jsonResponse(
          { error: "Project not found", code: "PROJECT_NOT_FOUND" },
          404,
        );
      }
      // Every field here, visibility and team included, is the owner's or an admin's to change.
      if (
        !(await canGovernProject(db, orgId, currentUserOid, projectOwnerId(existing)))
      ) {
        return governanceDenied();
      }
    }

    const updated = await service.updateProject(
      projectOid,
      input as {
        name?: string;
        description?: string;
        requirements?: Record<string, unknown>;
        visibility?: "private" | "team" | "org";
        teamId?: string | null;
        status?: "active" | "archived";
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(updated);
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

  const projectOid = validateProjectId(params.projectId);
  if (projectOid instanceof Response) return projectOid;

  try {
    const service = new ProjectService(db, orgId);
    const existing = await service.getProject(projectOid);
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
          { error: "Project not found", code: "PROJECT_NOT_FOUND" },
          404,
        );
      }
      const isOwner = projectOwnerId(existing).equals(currentUserOid);
      if (!isOwner && existing.visibility === "private") {
        return jsonResponse(
          { error: "Project not found", code: "PROJECT_NOT_FOUND" },
          404,
        );
      }
      const allowed = await canGovernProject(
        db,
        orgId,
        currentUserOid,
        projectOwnerId(existing),
      );
      if (!allowed) return governanceDenied();
    } else {
      const permCheck = await requirePermission(
        db,
        session.user.id,
        orgId,
        "project.delete",
      );
      if (permCheck instanceof Response) return permCheck;
    }

    await service.deleteProject(projectOid, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof ProjectNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PROJECT_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof ProjectDeleteBlockedError) {
      return jsonResponse(
        {
          error: err.message,
          code:
            err.reason === "active_benchmarks"
              ? "PROJECT_HAS_ACTIVE_BENCHMARKS"
              : "PROJECT_HAS_MONITORING",
        },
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

/** `{ compliance: { hipaa, gdpr, soc2, dataResidency } }` from a request body, or a 400. */
function readComplianceRequirements(raw: unknown): ComplianceRequirements | Response {
  const compliance = raw && typeof raw === "object" ? (raw as Record<string, unknown>).compliance : undefined;
  if (!compliance || typeof compliance !== "object" || Array.isArray(compliance)) {
    return jsonResponse({ error: "requirements.compliance must be an object", code: "VALIDATION_ERROR" }, 400);
  }
  const c = compliance as Record<string, unknown>;
  for (const key of ["hipaa", "gdpr", "soc2"] as const) {
    if (c[key] !== undefined && typeof c[key] !== "boolean") {
      return jsonResponse({ error: `requirements.compliance.${key} must be true or false`, code: "VALIDATION_ERROR" }, 400);
    }
  }
  const regions = c.dataResidency ?? [];
  if (!Array.isArray(regions) || regions.some((region) => typeof region !== "string" || !region.trim() || region.length > 40)) {
    return jsonResponse({ error: "requirements.compliance.dataResidency must be a list of region names", code: "VALIDATION_ERROR" }, 400);
  }
  return {
    hipaa: c.hipaa === true,
    gdpr: c.gdpr === true,
    soc2: c.soc2 === true,
    dataResidency: [...new Set((regions as string[]).map((region) => region.trim()))].slice(0, 20),
  };
}
