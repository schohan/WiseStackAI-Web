import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requireAnyPermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../lib/middleware";
import {
  COLLECTION_DELETE_PERMISSIONS,
  COLLECTION_READ_PERMISSIONS,
  COLLECTION_UPDATE_PERMISSIONS,
} from "../../../../../lib/features/model-collections/workflows/collections/collection-permissions";
import { canAccessModelCollection } from "../../../../../lib/features/model-collections/workflows/collections/collection-access";
import {
  ModelCollectionService,
  serializeModelCollection,
} from "../../../../../lib/features/model-collections/workflows/collections/model-collection.service";
import {
  ModelCollectionNameConflictError,
  ModelCollectionNotFoundError,
} from "../../../../../lib/features/model-collections/workflows/collections/model-collection.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function validateCollectionId(
  collectionId: string | undefined,
): Response | ObjectId {
  if (!collectionId || !ObjectId.isValid(collectionId)) {
    return jsonResponse(
      { error: "Invalid collection ID", code: "INVALID_COLLECTION_ID" },
      400,
    );
  }
  return new ObjectId(collectionId);
}

async function loadAccessibleCollection(
  db: import("mongodb").Db,
  orgId: ObjectId,
  collectionOid: ObjectId,
  userId: ObjectId,
): Promise<Response | import("../../../../../lib/features/model-collections/workflows/collections/model-collection.schema").ModelCollectionDocument> {
  const service = new ModelCollectionService(db, orgId);
  const collection = await service.getCollection(collectionOid);
  if (!collection) {
    return jsonResponse(
      { error: "Collection not found", code: "COLLECTION_NOT_FOUND" },
      404,
    );
  }

  const superadminUserIds = await getSuperadminUserIds(db);
  const isSuperadmin = superadminUserIds.some((id) => id.equals(userId));
  const createdBySuperadmin = superadminUserIds.some((id) =>
    id.equals(collection.createdBy),
  );
  if (!isSuperadmin && createdBySuperadmin) {
    return jsonResponse(
      { error: "Collection not found", code: "COLLECTION_NOT_FOUND" },
      404,
    );
  }

  if (!canAccessModelCollection(collection, userId)) {
    return jsonResponse(
      { error: "Collection not found", code: "COLLECTION_NOT_FOUND" },
      404,
    );
  }

  return collection;
}

export async function GET({ params, request }: APIContext): Promise<Response> {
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

  const collectionOid = validateCollectionId(params.collectionId);
  if (collectionOid instanceof Response) return collectionOid;

  const currentUserOid = new ObjectId(session.user.id);
  const collection = await loadAccessibleCollection(
    db,
    orgId,
    collectionOid,
    currentUserOid,
  );
  if (collection instanceof Response) return collection;

  return jsonResponse({ collection: serializeModelCollection(collection) });
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requireAnyPermission(
    db,
    session.user.id,
    orgId,
    COLLECTION_UPDATE_PERMISSIONS,
  );
  if (permCheck instanceof Response) return permCheck;

  const collectionOid = validateCollectionId(params.collectionId);
  if (collectionOid instanceof Response) return collectionOid;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const currentUserOid = new ObjectId(session.user.id);
  const existing = await loadAccessibleCollection(
    db,
    orgId,
    collectionOid,
    currentUserOid,
  );
  if (existing instanceof Response) return existing;

  const input: Record<string, unknown> = {};
  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length === 0) {
      return jsonResponse(
        { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.name = (body.name as string).trim();
  }
  if (body.description !== undefined) input.description = body.description;
  if (body.visibility !== undefined) {
    if (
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
    input.visibility = body.visibility;
  }
  if (body.inferenceIds !== undefined) {
    if (!Array.isArray(body.inferenceIds)) {
      return jsonResponse(
        { error: "inferenceIds must be an array", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.inferenceIds = body.inferenceIds.map(String);
  }
  if (body.addInferenceIds !== undefined) {
    if (!Array.isArray(body.addInferenceIds)) {
      return jsonResponse(
        { error: "addInferenceIds must be an array", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.addInferenceIds = body.addInferenceIds.map(String);
  }
  if (body.addModelIds !== undefined) {
    if (!Array.isArray(body.addModelIds)) {
      return jsonResponse(
        { error: "addModelIds must be an array", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.addModelIds = body.addModelIds.map(String);
  }
  if (body.removeInferenceIds !== undefined) {
    if (!Array.isArray(body.removeInferenceIds)) {
      return jsonResponse(
        { error: "removeInferenceIds must be an array", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.removeInferenceIds = body.removeInferenceIds.map(String);
  }
  if (body.removeModelIds !== undefined) {
    if (!Array.isArray(body.removeModelIds)) {
      return jsonResponse(
        { error: "removeModelIds must be an array", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.removeModelIds = body.removeModelIds.map(String);
  }

  if (Object.keys(input).length === 0) {
    return jsonResponse(
      { error: "No updatable fields provided", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new ModelCollectionService(db, orgId);
    const updated = await service.updateCollection(collectionOid, input, {
      headers: request.headers,
      actorId: currentUserOid,
    });
    return jsonResponse({ collection: serializeModelCollection(updated) });
  } catch (err) {
    if (err instanceof ModelCollectionNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "COLLECTION_NOT_FOUND" },
        404,
      );
    }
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

export async function DELETE({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requireAnyPermission(
    db,
    session.user.id,
    orgId,
    COLLECTION_DELETE_PERMISSIONS,
  );
  if (permCheck instanceof Response) return permCheck;

  const collectionOid = validateCollectionId(params.collectionId);
  if (collectionOid instanceof Response) return collectionOid;

  const currentUserOid = new ObjectId(session.user.id);
  const existing = await loadAccessibleCollection(
    db,
    orgId,
    collectionOid,
    currentUserOid,
  );
  if (existing instanceof Response) return existing;

  try {
    const service = new ModelCollectionService(db, orgId);
    await service.deleteCollection(collectionOid, {
      headers: request.headers,
      actorId: currentUserOid,
    });
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof ModelCollectionNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "COLLECTION_NOT_FOUND" },
        404,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
