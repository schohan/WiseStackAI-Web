import { type Db, ObjectId } from "mongodb";
import { projectOwnerId } from "./project-owner";
import { getSuperadminUserIds } from "../../middleware/rbac";
import { PROJECTS_COLLECTION, type ProjectDocument } from "./project.schema";

/**
 * The project when this user may see it, else null.
 * Private projects are visible only to their owner. Projects owned by a superadmin are
 * hidden from everyone else. Datasets and prompts follow their project's access.
 */
export async function findAccessibleProject(
  db: Db,
  orgId: ObjectId,
  userId: ObjectId,
  projectId: ObjectId,
): Promise<ProjectDocument | null> {
  const project = await db
    .collection<ProjectDocument>(PROJECTS_COLLECTION)
    .findOne({ _id: projectId, organizationId: orgId });
  if (!project) return null;
  const ownerId = projectOwnerId(project);
  const isOwner = ownerId.equals(userId);
  if (!isOwner && project.visibility === "private") return null;
  if (!isOwner) {
    const superadminIds = await getSuperadminUserIds(db);
    const viewerIsSuperadmin = superadminIds.some((id) => id.equals(userId));
    const ownedBySuperadmin = superadminIds.some((id) => id.equals(ownerId));
    if (ownedBySuperadmin && !viewerIsSuperadmin) return null;
  }
  return project;
}

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** API helper: the accessible project, or a 400/404 response. Missing and hidden look the same. */
export async function requireProjectAccess(
  db: Db,
  orgId: ObjectId,
  userId: string,
  projectId: unknown,
): Promise<ProjectDocument | Response> {
  if (typeof projectId !== "string" || !ObjectId.isValid(projectId)) {
    return json({ error: "projectId is required", code: "VALIDATION_ERROR" }, 400);
  }
  const project = await findAccessibleProject(db, orgId, new ObjectId(userId), new ObjectId(projectId));
  if (!project) return json({ error: "Project not found", code: "PROJECT_NOT_FOUND" }, 404);
  return project;
}
