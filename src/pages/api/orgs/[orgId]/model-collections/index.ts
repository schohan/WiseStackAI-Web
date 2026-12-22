import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { AUTH_COLLECTIONS } from "../../../../../lib/modules/auth/auth.schema";
import { getAccessibleTeams } from "../../../../../lib/team-context";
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
  type ModelCollectionDocument,
} from "../../../../../lib/features/model-collections/workflows/collections/model-collection.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function withListContext(
  db: ReturnType<typeof getMongoDb>,
  docs: ModelCollectionDocument[],
  teams: { id: string; name: string }[],
) {
  const teamNames = new Map(teams.map((team) => [team.id, team.name]));
  const missingTeamIds = [
    ...new Set(
      docs
        .map((doc) => doc.teamId?.toString() ?? "")
        .filter((id) => id.length > 0 && !teamNames.has(id) && ObjectId.isValid(id)),
    ),
  ];
  if (missingTeamIds.length > 0) {
    const extraTeams = await db
      .collection<{ _id: ObjectId; name?: string }>("teams")
      .find(
        { _id: { $in: missingTeamIds.map((id) => new ObjectId(id)) } },
        { projection: { name: 1 } },
      )
      .toArray();
    for (const team of extraTeams) {
      teamNames.set(
        team._id.toString(),
        typeof team.name === "string" && team.name.trim() ? team.name : "Team",
      );
    }
  }

  const creatorIds = [...new Set(docs.map((doc) => doc.createdBy.toString()))].filter((id) =>
    ObjectId.isValid(id),
  );
  const users =
    creatorIds.length > 0
      ? await db
          .collection<{ _id: ObjectId; email?: string; name?: string }>(AUTH_COLLECTIONS.users)
          .find(
            { _id: { $in: creatorIds.map((id) => new ObjectId(id)) } },
            { projection: { email: 1, name: 1 } },
          )
          .toArray()
      : [];
  const creators = new Map(
    users.map((user) => [
      user._id.toString(),
      {
        name: typeof user.name === "string" && user.name.trim() ? user.name.trim() : null,
        email: typeof user.email === "string" && user.email.trim() ? user.email.trim() : null,
      },
    ]),
  );

  return docs.map((doc) => {
    const serialized = serializeModelCollection(doc);
    return {
      ...serialized,
      teamName: serialized.teamId ? (teamNames.get(serialized.teamId) ?? null) : null,
      creator: creators.get(serialized.createdBy) ?? null,
    };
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

  const superadminUserIds = await getSuperadminUserIds(db);
  const currentUserOid = new ObjectId(session.user.id);
  const excludeCreatedByUserIds = superadminUserIds.some((id) => id.equals(currentUserOid))
    ? undefined
    : superadminUserIds;

  if (url.searchParams.get("scope") === "accessible") {
    try {
      const teams = await getAccessibleTeams(db, orgId, currentUserOid, request);
      const service = new ModelCollectionService(db, orgId);
      const collections = await service.listVisibleCollections(
        currentUserOid,
        teams.flatMap((team) => (ObjectId.isValid(team.id) ? [new ObjectId(team.id)] : [])),
        { excludeCreatedByUserIds },
      );
      const visible = collections.filter((collection) =>
        canAccessModelCollection(collection, currentUserOid),
      );
      return jsonResponse({
        collections: await withListContext(db, visible, teams),
        teams: teams.map((team) => ({ id: team.id, name: team.name })),
      });
    } catch (err) {
      logger.error({ err }, "request failed");
      return jsonResponse(
        { error: "Internal server error", code: "INTERNAL_ERROR" },
        500,
      );
    }
  }

  const teamIdResult = await resolveTeamIdForRequest(
    db,
    request,
    orgId,
    session.user.id,
    url.searchParams.get("teamId"),
  );
  if (teamIdResult instanceof Response) return teamIdResult;

  try {
    const service = new ModelCollectionService(db, orgId);
    const collections = await service.listCollections(teamIdResult, {
      excludeCreatedByUserIds,
      userId: currentUserOid,
    });

    const visible = collections.filter((c) =>
      canAccessModelCollection(c, currentUserOid),
    );

    return jsonResponse({
      collections: visible.map(serializeModelCollection),
    });
  } catch (err) {
    logger.error({ err }, "request failed");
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
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
