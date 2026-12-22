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
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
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

  const shareToken = params.shareToken?.trim();
  if (!shareToken) {
    return jsonResponse(
      { error: "shareToken is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const currentUserOid = new ObjectId(session.user.id);

  try {
    const service = new ModelCollectionService(db, orgId);
    const collection = await service.getCollectionByShareToken(shareToken);
    if (!collection) {
      return jsonResponse(
        { error: "Collection not found", code: "COLLECTION_NOT_FOUND" },
        404,
      );
    }

    const superadminUserIds = await getSuperadminUserIds(db);
    const isSuperadmin = superadminUserIds.some((id) => id.equals(currentUserOid));
    const createdBySuperadmin = superadminUserIds.some((id) =>
      id.equals(collection.createdBy),
    );
    if (!isSuperadmin && createdBySuperadmin) {
      return jsonResponse(
        { error: "Collection not found", code: "COLLECTION_NOT_FOUND" },
        404,
      );
    }
    if (!canAccessModelCollection(collection, currentUserOid)) {
      return jsonResponse(
        { error: "Collection not found", code: "COLLECTION_NOT_FOUND" },
        404,
      );
    }

    const evalModels = await service.getBenchmarkModels(collection._id);

    return jsonResponse({
      collection: serializeModelCollection(collection),
      ...evalModels,
    });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
