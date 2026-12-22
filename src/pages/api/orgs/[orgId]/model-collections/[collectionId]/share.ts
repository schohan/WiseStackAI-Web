import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requireAnyPermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../../lib/middleware";
import { canAccessModelCollection } from "../../../../../../lib/features/model-collections/workflows/collections/collection-access";
import { COLLECTION_READ_PERMISSIONS } from "../../../../../../lib/features/model-collections/workflows/collections/collection-permissions";
import {
  ModelCollectionService,
  serializeModelCollection,
} from "../../../../../../lib/features/model-collections/workflows/collections/model-collection.service";
import { ModelCollectionNotFoundError } from "../../../../../../lib/features/model-collections/workflows/collections/model-collection.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({ params, request, url }: APIContext): Promise<Response> {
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

  const collectionId = params.collectionId;
  if (!collectionId || !ObjectId.isValid(collectionId)) {
    return jsonResponse(
      { error: "Invalid collection ID", code: "INVALID_COLLECTION_ID" },
      400,
    );
  }

  const currentUserOid = new ObjectId(session.user.id);
  const collectionOid = new ObjectId(collectionId);

  try {
    const service = new ModelCollectionService(db, orgId);
    const existing = await service.getCollection(collectionOid);
    if (!existing) {
      return jsonResponse(
        { error: "Collection not found", code: "COLLECTION_NOT_FOUND" },
        404,
      );
    }

    const superadminUserIds = await getSuperadminUserIds(db);
    const isSuperadmin = superadminUserIds.some((id) => id.equals(currentUserOid));
    const createdBySuperadmin = superadminUserIds.some((id) =>
      id.equals(existing.createdBy),
    );
    if (!isSuperadmin && createdBySuperadmin) {
      return jsonResponse(
        { error: "Collection not found", code: "COLLECTION_NOT_FOUND" },
        404,
      );
    }
    if (!canAccessModelCollection(existing, currentUserOid)) {
      return jsonResponse(
        { error: "Collection not found", code: "COLLECTION_NOT_FOUND" },
        404,
      );
    }

    const updated = await service.ensureShareToken(collectionOid, {
      headers: request.headers,
      actorId: currentUserOid,
    });

    const origin = url.origin;
    const shareUrl = `${origin}/app/collections/shared/${updated.shareToken}`;

    return jsonResponse({
      collection: serializeModelCollection(updated),
      shareUrl,
    });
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
