import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requireAnyPermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
  getSuperadminUserIds,
} from "../../../../../lib/middleware";
import {
  COLLECTION_CREATE_PERMISSIONS,
  COLLECTION_READ_PERMISSIONS,
} from "../../../../../lib/features/model-collections/workflows/collections/collection-permissions";
import { canAccessModelCollection } from "../../../../../lib/features/model-collections/workflows/collections/collection-access";
import {
  ModelCollectionService,
  serializeModelCollection,
} from "../../../../../lib/features/model-collections/workflows/collections/model-collection.service";
import {
  ModelCollectionNameConflictError,
  type CreateModelCollectionInput,
} from "../../../../../lib/features/model-collections/workflows/collections/model-collection.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requireAnyPermission(
    db,
    session.user.id,
    orgId,
    COLLECTION_READ_PERMISSIONS,
  );
  if (permCheck instanceof Response) return permCheck;

  const teamIdResult = await resolveTeamIdForRequest(
    db,
    request,
    orgId,
    session.user.id,
    url.searchParams.get("teamId"),
  );
  if (teamIdResult instanceof Response) return teamIdResult;

  const superadminUserIds = await getSuperadminUserIds(db);
  const currentUserOid = new ObjectId(session.user.id);

  try {
    const service = new ModelCollectionService(db, orgId);
    const collections = await service.listCollections(teamIdResult, {
      excludeCreatedByUserIds: superadminUserIds.some((id) => id.equals(currentUserOid))
        ? undefined
        : superadminUserIds,
      userId: currentUserOid,
    });

    const visible = collections.filter((c) =>
      canAccessModelCollection(c, currentUserOid),
    );

    return jsonResponse({
      collections: visible.map(serializeModelCollection),
    });
  } catch {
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

  const permCheck = await requireAnyPermission(
    db,
    session.user.id,
    orgId,
    COLLECTION_CREATE_PERMISSIONS,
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

  if (typeof body.name !== "string" || body.name.trim().length === 0) {
    return jsonResponse(
      { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (body.inferenceIds !== undefined && !Array.isArray(body.inferenceIds)) {
    return jsonResponse(
      { error: "inferenceIds must be an array", code: "VALIDATION_ERROR" },
      400,
    );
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

  try {
    const explicitTeamId =
      typeof body.teamId === "string" && body.teamId.trim() !== "" ? body.teamId : null;

    const teamIdResult = await resolveTeamIdForRequest(
      db,
      request,
      orgId,
      session.user.id,
      explicitTeamId,
    );
    if (teamIdResult instanceof Response) return teamIdResult;

    const service = new ModelCollectionService(db, orgId);
    const collection = await service.createCollection(
      {
        teamId: teamIdResult.toString(),
        name: (body.name as string).trim(),
        description:
          typeof body.description === "string" ? body.description.trim() : undefined,
        inferenceIds: Array.isArray(body.inferenceIds)
          ? body.inferenceIds.map(String)
          : [],
        modelIds: Array.isArray(body.modelIds) ? body.modelIds.map(String) : undefined,
        visibility:
          (body.visibility as CreateModelCollectionInput["visibility"]) ?? "team",
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse({ collection: serializeModelCollection(collection) }, 201);
  } catch (err) {
    if (err instanceof ModelCollectionNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "COLLECTION_NAME_CONFLICT" },
        409,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
